// Per-map custom course persistence in localStorage for Whoop Sim v4 Track Editor.

import {
  decodeCourseShareCode,
  encodeCourseShareCode,
  estimateCourseBaseMedals,
  normalizeCourseData,
} from './course_codec.js';
import { getMapDef } from './maps.js';

const COURSES_STORAGE_KEY = 'whoop_sim_v4_custom_courses';
const ACTIVE_COURSE_KEY = 'whoop_sim_v4_active_courses';
const MAX_COURSES_PER_MAP = 12;

export class CourseStore {
  constructor() {
    this.byMap = this._loadAll();
    this.activeByMap = this._loadActiveMap();
  }

  _loadAll() {
    try {
      const raw = window.localStorage.getItem(COURSES_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  _saveAll() {
    try {
      window.localStorage.setItem(COURSES_STORAGE_KEY, JSON.stringify(this.byMap));
    } catch {
      // Ignore quota or private mode errors
    }
  }

  _loadActiveMap() {
    try {
      const raw = window.localStorage.getItem(ACTIVE_COURSE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  _saveActiveMap() {
    try {
      window.localStorage.setItem(ACTIVE_COURSE_KEY, JSON.stringify(this.activeByMap));
    } catch {
      // Ignore
    }
  }

  listCourses(mapId) {
    const arr = this.byMap[mapId];
    return Array.isArray(arr) ? arr : [];
  }

  getTotalCustomCourseCount() {
    let total = 0;
    for (const arr of Object.values(this.byMap)) {
      if (Array.isArray(arr)) total += arr.length;
    }
    return total;
  }

  getCourse(mapId, courseId) {
    if (!courseId || courseId === 'official') return null;
    const arr = this.listCourses(mapId);
    return arr.find((c) => c.id === courseId) || null;
  }

  getActiveCourseId(mapId) {
    const id = this.activeByMap[mapId];
    if (!id || id === 'official') return 'official';
    return this.getCourse(mapId, id) ? id : 'official';
  }

  setActiveCourseId(mapId, courseId) {
    if (!courseId || courseId === 'official' || !this.getCourse(mapId, courseId)) {
      this.activeByMap[mapId] = 'official';
    } else {
      this.activeByMap[mapId] = courseId;
    }
    this._saveActiveMap();
    return this.activeByMap[mapId];
  }

  getActiveCourseResolved(mapDef) {
    const courseId = this.getActiveCourseId(mapDef.id);
    if (courseId === 'official') {
      return {
        courseId: 'official',
        name: 'Official Course',
        isCustom: false,
        gates: mapDef.gates,
        spawn: mapDef.launchPad,
        medals: mapDef.medals,
      };
    }
    const saved = this.getCourse(mapDef.id, courseId);
    if (!saved) {
      return {
        courseId: 'official',
        name: 'Official Course',
        isCustom: false,
        gates: mapDef.gates,
        spawn: mapDef.launchPad,
        medals: mapDef.medals,
      };
    }
    return {
      courseId: saved.id,
      name: saved.name,
      isCustom: true,
      gates: saved.gates,
      spawn: saved.spawn,
      medals: estimateCourseBaseMedals(saved.gates, mapDef.openCeiling),
    };
  }

  saveCourse(mapDef, rawCourse) {
    const norm = normalizeCourseData({ ...rawCourse, mapId: mapDef.id }, mapDef.bounds);
    const list = [...this.listCourses(mapDef.id)];
    const existingIdx = list.findIndex((c) => c.id === norm.id);
    if (existingIdx >= 0) {
      list[existingIdx] = norm;
    } else {
      if (list.length >= MAX_COURSES_PER_MAP) {
        list.pop();
      }
      list.unshift(norm);
    }
    this.byMap[mapDef.id] = list;
    this.activeByMap[mapDef.id] = norm.id;
    this._saveAll();
    this._saveActiveMap();
    return norm;
  }

  deleteCourse(mapId, courseId) {
    if (!courseId || courseId === 'official') return false;
    const list = this.listCourses(mapId);
    const next = list.filter((c) => c.id !== courseId);
    if (next.length === list.length) return false;
    this.byMap[mapId] = next;
    if (this.activeByMap[mapId] === courseId) {
      this.activeByMap[mapId] = 'official';
      this._saveActiveMap();
    }
    this._saveAll();
    return true;
  }

  exportShareCode(course) {
    return encodeCourseShareCode(course);
  }

  importShareCode(rawCode) {
    const decoded = decodeCourseShareCode(rawCode);
    const targetMap = getMapDef(decoded.mapId);
    if (!targetMap || targetMap.id !== decoded.mapId) {
      throw new Error(`Unknown map ID in course code: ${decoded.mapId}`);
    }
    const saved = this.saveCourse(targetMap, {
      ...decoded,
      id: `imp_${Date.now().toString(36)}`,
    });
    return { course: saved, mapDef: targetMap };
  }
}
