import api from './api';

export const authService = {
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }).then((r) => r.data),
  resetPassword: (payload) => api.post('/auth/reset-password', payload).then((r) => r.data),
  updateProfile: (payload) => api.put('/auth/profile', payload).then((r) => r.data),
  changePassword: (payload) => api.put('/auth/change-password', payload).then((r) => r.data),
  listUsers: (params) => api.get('/auth/users', { params }).then((r) => r.data),
  updateUserAccess: (id, payload) => api.patch(`/auth/users/${id}`, payload).then((r) => r.data),
};

export const dashboardService = {
  getOverview: (params) => api.get('/dashboard/overview', { params }).then((r) => r.data),
  globalSearch: (q) => api.get('/search', { params: { q } }).then((r) => r.data),
  getHealth: () => api.get('/health').then((r) => r.data),
};

export const employeeService = {
  list: (params) => api.get('/employees', { params }).then((r) => r.data),
  getById: (id) => api.get(`/employees/${id}`).then((r) => r.data),
  create: (payload) => api.post('/employees', payload).then((r) => r.data),
  update: (id, payload) => api.put(`/employees/${id}`, payload).then((r) => r.data),
  deactivate: (id) => api.patch(`/employees/${id}/deactivate`).then((r) => r.data),
  remove: (id) => api.delete(`/employees/${id}`).then((r) => r.data),
  uploadPhoto: (id, file) => {
    const form = new FormData();
    form.append('photo', file);
    return api
      .post(`/employees/${id}/photo`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
};

export const organizationService = {
  listPods: () => api.get('/pods').then((r) => r.data),
  getPod: (id) => api.get(`/pods/${id}`).then((r) => r.data),
  createPod: (payload) => api.post('/pods', payload).then((r) => r.data),
  updatePod: (id, payload) => api.put(`/pods/${id}`, payload).then((r) => r.data),

  listBrands: (params) => api.get('/brands', { params }).then((r) => r.data),
  getBrand: (id) => api.get(`/brands/${id}`).then((r) => r.data),
  createBrand: (payload) => api.post('/brands', payload).then((r) => r.data),
  updateBrand: (id, payload) => api.put(`/brands/${id}`, payload).then((r) => r.data),
  updateBrandProcesses: (id, processes) =>
    api.put(`/brands/${id}/processes`, { processes }).then((r) => r.data),
  deactivateBrand: (id) => api.patch(`/brands/${id}/deactivate`).then((r) => r.data),

  listProcesses: () => api.get('/processes').then((r) => r.data),
  listSkills: () => api.get('/processes/skills').then((r) => r.data),
  createProcess: (payload) => api.post('/processes', payload).then((r) => r.data),
  updateProcess: (id, payload) => api.put(`/processes/${id}`, payload).then((r) => r.data),

  listShifts: () => api.get('/shifts').then((r) => r.data),
  createShift: (payload) => api.post('/shifts', payload).then((r) => r.data),
  updateShift: (id, payload) => api.put(`/shifts/${id}`, payload).then((r) => r.data),

  listAssignments: (params) => api.get('/assignments', { params }).then((r) => r.data),
  createAssignment: (payload) => api.post('/assignments', payload).then((r) => r.data),
  updateAssignment: (id, payload) => api.put(`/assignments/${id}`, payload).then((r) => r.data),
  deleteAssignment: (id) => api.delete(`/assignments/${id}`).then((r) => r.data),
};

export const calendarService = {
  listHolidays: (params) => api.get('/holidays', { params }).then((r) => r.data),
  createHoliday: (payload) => api.post('/holidays', payload).then((r) => r.data),
  updateHoliday: (id, payload) => api.put(`/holidays/${id}`, payload).then((r) => r.data),
  deleteHoliday: (id) => api.delete(`/holidays/${id}`).then((r) => r.data),

  listWeeklyOffs: (params) => api.get('/weekly-offs', { params }).then((r) => r.data),
  createWeeklyOff: (payload) => api.post('/weekly-offs', payload).then((r) => r.data),
  updateWeeklyOff: (id, payload) => api.put(`/weekly-offs/${id}`, payload).then((r) => r.data),

  listCoverageRules: (params) => api.get('/coverage', { params }).then((r) => r.data),
  getCoveragePreview: (params) => api.get('/coverage/preview', { params }).then((r) => r.data),
  createCoverageRule: (payload) => api.post('/coverage', payload).then((r) => r.data),
  updateCoverageRule: (id, payload) => api.put(`/coverage/${id}`, payload).then((r) => r.data),
  deleteCoverageRule: (id) => api.delete(`/coverage/${id}`).then((r) => r.data),

  getAvailability: (params) => api.get('/availability', { params }).then((r) => r.data),
  upsertAvailability: (payload) => api.put('/availability/entry', payload).then((r) => r.data),
  bulkAvailability: (payload) => api.put('/availability/bulk', payload).then((r) => r.data),
  updatePreferences: (payload, empId = null) =>
    api
      .put(empId ? `/availability/preferences/${empId}` : '/availability/preferences', payload)
      .then((r) => r.data),

  listLeaves: (params) => api.get('/leaves', { params }).then((r) => r.data),
  previewLeaveImpact: (params) => api.get('/leaves/impact-preview', { params }).then((r) => r.data),
  submitLeave: (payload) => api.post('/leaves', payload).then((r) => r.data),
  decideLeave: (id, payload) => api.patch(`/leaves/${id}/decision`, payload).then((r) => r.data),
};

export const rosterService = {
  list: (params) => api.get('/rosters', { params }).then((r) => r.data),
  getById: (id, params) => api.get(`/rosters/${id}`, { params }).then((r) => r.data),
  generate: (payload) => api.post('/rosters/generate', payload).then((r) => r.data),
  revalidate: (id) => api.post(`/rosters/${id}/revalidate`).then((r) => r.data),
  editCell: (id, payload) => api.put(`/rosters/${id}/cells`, payload).then((r) => r.data),
  getBackupRecommendations: (id, payload) =>
    api.post(`/rosters/${id}/backup-recommendations`, payload).then((r) => r.data),
  getUnavailabilityImpact: (id, payload) =>
    api.post(`/rosters/${id}/unavailability-impact`, payload).then((r) => r.data),
  applyDynamicReassignment: (id, payload) =>
    api.post(`/rosters/${id}/apply-dynamic-reassignment`, payload).then((r) => r.data),
  partialRegenerate: (id, payload) =>
    api.post(`/rosters/${id}/partial-regenerate`, payload).then((r) => r.data),
  getVersions: (id, params) => api.get(`/rosters/${id}/versions`, { params }).then((r) => r.data),
  rollback: (id, payload) => api.post(`/rosters/${id}/rollback`, payload).then((r) => r.data),

  listConflicts: (params) => api.get('/roster-conflicts', { params }).then((r) => r.data),
  getConflictSuggestions: (id) => api.get(`/roster-conflicts/${id}/suggestions`).then((r) => r.data),
  resolveConflict: (id, payload) =>
    api.post(`/roster-conflicts/${id}/resolve`, payload).then((r) => r.data),

  listApprovals: (params) => api.get('/roster-approvals', { params }).then((r) => r.data),
  processApprovalAction: (rosterId, payload) =>
    api.post(`/roster-approvals/${rosterId}/action`, payload).then((r) => r.data),
};

export const aiService = {
  listConversations: () => api.get('/ai/conversations').then((r) => r.data),
  chat: (payload) => api.post('/ai/chat', payload).then((r) => r.data),
  deleteConversation: (id) => api.delete(`/ai/conversations/${id}`).then((r) => r.data),
};

export const reportService = {
  fetchJson: (params) => api.get('/reports', { params: { ...params, format: 'json' } }).then((r) => r.data),
  downloadBlob: async (params, filename) => {
    const response = await api.get('/reports', { params, responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};

export const governanceService = {
  listNotifications: (params) => api.get('/notifications', { params }).then((r) => r.data),
  markRead: (id) => api.patch(`/notifications/${id}/read`).then((r) => r.data),
  markAllRead: () => api.patch('/notifications/read-all').then((r) => r.data),
  listAuditLogs: (params) => api.get('/audit-logs', { params }).then((r) => r.data),
};
