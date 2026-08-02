# Teacher Classroom & Student Attendance Management - Implementation TODO

## Backend (Completed ✓)
- [x] B1: Add snapshot fields to `StudentAttendance` model (teacherClassId, teacherName, className, sectionName, subjectName, academicYear, attendanceDate, attendanceStatus)
- [x] B2: Extend `AttendanceLog` type enum with classroom log types
- [x] B3: Fix `staffClassroomController.js` (getClassStudents flattening, getAttendanceForDate id, getMyClasses assigned student count)

## Frontend - Staff (Completed ✓)
- [x] F1: Rebuild `staff-my-classes.html` (class cards, create/edit class modals, buttons)
- [x] F2: Rebuild `staff-student-attendance.html` (attendance history + filters + stats)
- [x] F3: Create `staff-student-details.html` (student profile teacher view)
- [x] F1b: Fix `staff-class-details.html` - student rendering with nested `{ studentId, student: {...} }` structure
- [x] F1c: Fix `staff-take-attendance.html` - markedByStaffId fallback to teacherName

## Frontend - Admin (additive)
- [ ] F4: Append Classroom Monitoring section to `admin-dashboard.html`

## Housekeeping
- [x] H1: Bump cache-busting version on modified pages (v2.0 → v2.1)

## Testing
- [ ] T1: Start server and run end-to-end verification
