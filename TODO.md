# TODO - Fix "jwt malformed" error on New Student Admission

## Steps
- [x] 1. Harden `backend/middleware/auth.js` to return clear, consistent JWT error messages (distinguish malformed/invalid/expired).
- [x] 2. Fix `frontend/script.js` `DashAPI.apiCall` to:
       - sanitize/trim the JWT token (strip whitespace/quotes) before sending
       - properly handle FormData (delete `Content-Type` so browser sets multipart boundary)
- [x] 3. Refactor `frontend/dashboards/new-admission.html` submit handler to use the shared `DashAPI.apiCall` helper instead of a hardcoded direct `fetch`.
- [x] 4. Add a clear session-expired / auth error message in the `new-admission.html` submit handler.
- [x] 5. Fix `backend/controllers/admissionController.js`:
       - Make `getNextApplicationNo` collision-proof (checks both AdmissionApplication and Student rollNo to avoid duplicate unique key errors from orphaned rows).
       - Add cleanup of the admission document if linked Student/User/Fees creation fails.
       - Log and surface the real server error instead of a generic "Server error".
- [x] 6. Validate syntax of changed files (`node --check` passed).
