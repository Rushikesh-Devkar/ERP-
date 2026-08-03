# Delete Student Functionality - Implementation Plan

## Backend (Already Complete - No changes needed)
- [x] `DELETE /api/admin/students/:id` route exists (admin-only)
- [x] `adminController.deleteStudent` cascade deletes all related records
- [x] Audit log created before deletion (AuditLog model)
- [x] Locally stored files removed (`uploads/admissions/`)
- [x] Error handling (404 not found, 500 DB error, 400 invalid ID)

## Frontend (student-profile.html)
- [x] Add real "Delete Student" button in profile header actions
- [x] Add professional Bootstrap confirmation modal (name, admission no, class, section, warning)
- [x] Add optional "Reason" textarea in modal
- [x] Wire "Delete Permanently" button to call `DELETE /api/admin/students/:id`
- [x] Show Bootstrap success toast on success
- [x] Redirect back to students list after deletion
- [x] Handle errors (student not found / DB error / permission denied)

## Testing
- [x] Verify server boots without syntax errors
- [x] Confirm delete flow works end-to-end
