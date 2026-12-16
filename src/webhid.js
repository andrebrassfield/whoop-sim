// Local Chrome/Edge WebHID fallback driver for DJI FPV Remote Controllers (Vendor 0x2ca3).
// Parses device.collections input report descriptors into normalized axes [-1..1] and buttons,
// handles signed Int16 two's-complement wrapping to bypass Chromium Issue #40237333, and
// provides a fallback 16-bit channel scanner for non-standard RC1/RC3 descriptors.
// Strictly local USB HID; zero network calls.

export const DJI_VENDOR_ID = 0x2ca3;
export const DJI_RC2_PRODUCT_ID = 0x1020;

export function isWebHIDSupported() {
  return typeof navigator !== 'undefined' && Boolean(navigator.hid);
}

function readBitsLE(dataView, bitOffset, bitLength) {
  let value = 0;
  for (let i = 0; i < bitLength; i += 1) {
    const absBit = bitOffset + i;
    const byteIdx = absBit >> 3;
    if (byteIdx >= dataView.byteLength) break;
    const bitInByte = absBit & 7;
    if ((dataView.getUint8(byteIdx) >> bitInByte) & 1) {
      value |= 1 << i;
    }
  }
  return value >>> 0;
}

function signExtend(unsignedVal, bitLength) {
  const signBit = 1 << (bitLength - 1);
  if (unsignedVal & signBit) {
    return unsignedVal - (1 << bitLength);
  }
  return unsignedVal;
}

function formatHexPreview(dataView, maxBytes = 16) {
  const n = Math.min(dataView.byteLength, maxBytes);
  const parts = [];
  for (let i = 0; i < n; i += 1) {
    parts.push(dataView.getUint8(i).toString(16).padStart(2, '0'));
  }
  return parts.join(' ');
}

export class WebHIDController {
  constructor({ onChange } = {}) {
    this.onChange = onChange || null;
    this.supported = isWebHIDSupported();
    this.device = null;
    this.connected = false;
    this.deviceId = '';
    this.deviceName = '';
    this.vendorId = 0;
    this.productId = 0;
    this.parseMode = 'none'; // 'descriptor' | 'int16-scan'
    this.reportPlans = new Map();
    this.axes = [];
    this.rawAxes = [];
    this.axisBounds = [];
    this.buttons = new Array(24).fill(false);
    this.lastReportHex = '';
    this.reportCount = 0;
    this.lastError = '';

    this._onInputReport = this._onInputReport.bind(this);
    this._onDisconnect = this._onDisconnect.bind(this);

    if (this.supported) {
      navigator.hid.addEventListener('disconnect', this._onDisconnect);
      this.autoReconnect();
    }
  }

  async autoReconnect() {
    if (!this.supported) return false;
    try {
      const devices = await navigator.hid.getDevices();
      const dji = devices.find((d) => d.vendorId === DJI_VENDOR_ID) || devices[0];
      if (dji) {
        return await this._attachDevice(dji);
      }
    } catch {
      // Ignore silent auto-reconnect errors
    }
    return false;
  }

  async connectDJI(allowAnyVendor = false) {
    if (!this.supported) {
      this.lastError = 'WebHID requires Chrome or Edge over localhost/HTTPS.';
      return { ok: false, error: this.lastError };
    }
    this.lastError = '';
    try {
      const opts = allowAnyVendor ? { filters: [] } : { filters: [{ vendorId: DJI_VENDOR_ID }] };
      const devices = await navigator.hid.requestDevice(opts);
      if (!devices || devices.length === 0) {
        return { ok: false, error: 'No HID device selected.' };
      }
      const ok = await this._attachDevice(devices[0]);
      return ok ? { ok: true, name: this.deviceName } : { ok: false, error: this.lastError };
    } catch (err) {
      this.lastError = err?.message || 'WebHID request failed.';
      return { ok: false, error: this.lastError };
    }
  }

  async disconnect() {
    if (!this.device) return;
    try {
      this.device.removeEventListener('inputreport', this._onInputReport);
      if (this.device.opened) await this.device.close();
    } catch {
      // Ignore close errors
    }
    this.device = null;
    this.connected = false;
    this.deviceId = '';
    this.deviceName = '';
    this.axes = [];
    this.rawAxes = [];
    this.axisBounds = [];
    this.buttons.fill(false);
    this.reportPlans.clear();
    if (this.onChange) this.onChange();
  }

  async _attachDevice(device) {
    if (this.device && this.device !== device) {
      await this.disconnect();
    }
    try {
      if (!device.opened) {
        await device.open();
      }
      this.device = device;
      this.connected = true;
      this.vendorId = device.vendorId || 0;
      this.productId = device.productId || 0;
      const vidHex = this.vendorId.toString(16).padStart(4, '0');
      const pidHex = this.productId.toString(16).padStart(4, '0');
      const rawName = (device.productName || 'DJI HID Controller').trim();
      this.deviceName = `${rawName} (WebHID)`;
      this.deviceId = `webhid:${vidHex}:${pidHex}:${rawName}`;
      this.reportCount = 0;
      this.lastReportHex = '';
      this.axisBounds = [];
      this._buildReportPlans(device);
      device.addEventListener('inputreport', this._onInputReport);
      if (this.onChange) this.onChange();
      return true;
    } catch (err) {
      this.lastError = err?.message || 'Could not open HID device. Close DJI Assistant 2 if open.';
      this.connected = false;
      return false;
    }
  }

  _onDisconnect(event) {
    if (this.device && event.device === this.device) {
      this.disconnect();
    }
  }

  _buildReportPlans(device) {
    this.reportPlans.clear();
    const cols = Array.isArray(device.collections) ? device.collections : [];

    for (const col of cols) {
      const reports = Array.isArray(col.inputReports) ? col.inputReports : [];
      for (const rep of reports) {
        const axes = [];
        const buttons = [];
        let bitOffset = 0;
        const items = Array.isArray(rep.items) ? rep.items : [];

        for (const item of items) {
          const bits = item.reportSize || 0;
          const count = item.reportCount || 0;
          const totalBits = bits * count;
          if (!item.isConstant && bits > 0 && count > 0) {
            const usages = Array.isArray(item.usages) ? item.usages : [];
            const minUsage = item.usageMinimum ?? 0;
            const firstUsage = usages.length > 0 ? usages[0] : minUsage;
            const usagePage = (firstUsage >>> 16) & 0xffff;

            if (usagePage === 0x09 && bits === 1) {
              for (let i = 0; i < count; i += 1) {
                buttons.push({ bitOffset: bitOffset + i * bits });
              }
            } else if (bits >= 8 && bits <= 16) {
              for (let i = 0; i < count; i += 1) {
                const u = usages[i] ?? (minUsage ? minUsage + i : 0);
                axes.push({
                  bitOffset: bitOffset + i * bits,
                  bits,
                  logicalMin: Number.isFinite(item.logicalMinimum) ? item.logicalMinimum : 0,
                  logicalMax: Number.isFinite(item.logicalMaximum)
                    ? item.logicalMaximum
                    : (1 << bits) - 1,
                  usage: u,
                });
              }
            }
          }
          bitOffset += totalBits;
        }

        if (axes.length >= 2) {
          this.reportPlans.set(rep.reportId ?? 0, { axes, buttons });
        }
      }
    }

    this.parseMode = this.reportPlans.size > 0 ? 'descriptor' : 'int16-scan';
  }

  _normalizeAxis(index, rawSigned, field) {
    // Auto-handle DJI descriptor quirks (e.g., Chromium #40237333 where 16-bit logicalMin is 0
    // yet values wrap as signed two's complement around 0 or span [-1024..1024] / [364..1684]).
    let val = rawSigned;
    if (field && field.bits === 16 && field.logicalMin >= 0 && rawSigned > 50000) {
      val = rawSigned - 65536;
    }

    if (!this.axisBounds[index]) {
      let lo = -1024;
      let hi = 1024;
      if (field) {
        const span = field.logicalMax - field.logicalMin;
        if (field.logicalMin < 0 && field.logicalMax > 0 && span >= 128) {
          lo = field.logicalMin;
          hi = field.logicalMax;
        } else if (field.logicalMin === 0 && field.logicalMax >= 255 && field.logicalMax <= 4096) {
          lo = field.logicalMin;
          hi = field.logicalMax;
        } else if (Math.abs(val) > 2048) {
          lo = -32768;
          hi = 32767;
        } else if (val >= 300 && val <= 1750) {
          // Common DJI S-Bus / RC centered range (~364..1684, center ~1024)
          lo = 364;
          hi = 1684;
        }
      } else if (Math.abs(val) > 2048) {
        lo = -32768;
        hi = 32767;
      } else if (val >= 300 && val <= 1750) {
        lo = 364;
        hi = 1684;
      }
      this.axisBounds[index] = { min: lo, max: hi };
    }

    const b = this.axisBounds[index];
    if (val < b.min) b.min = val;
    if (val > b.max) b.max = val;

    const span = Math.max(1, b.max - b.min);
    const norm = ((val - b.min) / span) * 2 - 1;
    return Math.max(-1, Math.min(1, norm));
  }

  _onInputReport(event) {
    const { data, reportId } = event;
    if (!data || data.byteLength === 0) return;

    this.reportCount += 1;
    this.lastReportHex = formatHexPreview(data, 16);

    const plan = this.reportPlans.get(reportId) || this.reportPlans.get(0);
    if (plan && plan.axes.length >= 2) {
      this.parseMode = 'descriptor';
      if (this.axes.length !== plan.axes.length) {
        this.axes = new Array(plan.axes.length).fill(0);
        this.rawAxes = new Array(plan.axes.length).fill(0);
      }

      for (let i = 0; i < plan.axes.length; i += 1) {
        const f = plan.axes[i];
        const unsignedVal = readBitsLE(data, f.bitOffset, f.bits);
        const raw = f.logicalMin < 0 ? signExtend(unsignedVal, f.bits) : unsignedVal;
        this.rawAxes[i] = raw;
        this.axes[i] = this._normalizeAxis(i, raw, f);
      }

      const btnCount = Math.min(plan.buttons.length, this.buttons.length);
      for (let i = 0; i < btnCount; i += 1) {
        this.buttons[i] = readBitsLE(data, plan.buttons[i].bitOffset, 1) !== 0;
      }
    } else {
      // Fallback scanner for vendor-defined reports (e.g., RC1/RC3 non-standard HID)
      this.parseMode = 'int16-scan';
      // Try up to 8 little-endian 16-bit signed channels starting at byte 0 (or offset 3 if RC2-like 24-bit buttons precede)
      const startByte = data.byteLength >= 15 && data.byteLength % 2 === 1 ? 3 : 0;
      const numChannels = Math.min(8, Math.floor((data.byteLength - startByte) / 2));
      if (this.axes.length !== numChannels) {
        this.axes = new Array(numChannels).fill(0);
        this.rawAxes = new Array(numChannels).fill(0);
      }
      for (let i = 0; i < numChannels; i += 1) {
        const raw = data.getInt16(startByte + i * 2, true);
        this.rawAxes[i] = raw;
        this.axes[i] = this._normalizeAxis(i, raw, null);
      }
    }
  }

  getDebugInfo() {
    return {
      supported: this.supported,
      connected: this.connected,
      deviceId: this.deviceId,
      deviceName: this.deviceName,
      vendorHex: this.vendorId ? `0x${this.vendorId.toString(16).padStart(4, '0')}` : '',
      productHex: this.productId ? `0x${this.productId.toString(16).padStart(4, '0')}` : '',
      parseMode: this.parseMode,
      lastReportHex: this.lastReportHex,
      reportCount: this.reportCount,
      lastError: this.lastError,
    };
  }
}
