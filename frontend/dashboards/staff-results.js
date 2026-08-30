/* ============================================================
   STAFF RESULTS - RESULT MANAGEMENT
============================================================ */

// ------------------------------------------------------------
// API BASE URL
// ------------------------------------------------------------

const API_BASE_URL = '/api';


// ------------------------------------------------------------
// GLOBAL VARIABLES
// ------------------------------------------------------------

let currentResult = null;
let currentClass = null;
let currentSection = null;
let resultModal = null;


// ------------------------------------------------------------
// PAGE LOAD
// ------------------------------------------------------------

document.addEventListener('DOMContentLoaded', () => {

    resultModal = new bootstrap.Modal(
        document.getElementById('resultModal')
    );

    loadStaffProfile();

    // Remember the last-used Academic Year / Examination so the
    // teacher doesn't have to retype it every time they open this
    // page -- and auto-load classes immediately if we have both.
    try {
        const savedYear = localStorage.getItem('staffResults_academicYear');
        const savedExam = localStorage.getItem('staffResults_examName');

        if (savedYear) {
            document.getElementById('academicYear').value = savedYear;
        }
        if (savedExam) {
            document.getElementById('examName').value = savedExam;
        }
    } catch (e) {
        // localStorage unavailable - ignore, fall back to manual entry
    }

    const hasSavedExam =
        document.getElementById('examName').value.trim();

    if (hasSavedExam) {
        loadMyClasses();
    }

});


// ============================================================
// STAFF PROFILE
// ============================================================

function loadStaffProfile() {

    try {

        const user =
            JSON.parse(
                localStorage.getItem('user') ||
                localStorage.getItem('staff') ||
                '{}'
            );

        const name =
            user.fullName ||
            user.name ||
            user.username ||
            'Staff';

        document.getElementById('staffName').textContent =
            name;

    } catch (error) {

        console.error(
            'Unable to load staff profile:',
            error
        );

    }

}


// ============================================================
// LOAD MY CLASSES
// ============================================================

async function loadMyClasses() {

    const container =
        document.getElementById(
            'classesContainer'
        );

    const loading =
        document.getElementById(
            'loading'
        );

    const academicYear =
        document.getElementById(
            'academicYear'
        ).value;

    const examName =
        document.getElementById(
            'examName'
        ).value.trim();


    if (!examName) {

        showMessage(
            'Please enter examination name.',
            'warning'
        );

        return;
    }

    // Remember this choice so the page can auto-fill and
    // auto-load next time (see the DOMContentLoaded handler above).
    try {
        localStorage.setItem('staffResults_academicYear', academicYear);
        localStorage.setItem('staffResults_examName', examName);
    } catch (e) {
        // localStorage unavailable - ignore
    }


    loading.classList.remove('d-none');

    container.innerHTML = '';

    try {

        /*
         * IMPORTANT:
         * This endpoint assumes your staff classroom
         * controller exposes assigned classes.
         */

        const response =
    await apiFetch(
        `/staff/class-results/my-classes?academicYear=${encodeURIComponent(
            academicYear
        )}&examName=${encodeURIComponent(examName)}`
    );


        if (!response.ok) {

            throw new Error(
                response.data?.message ||
                'Unable to load classes'
            );

        }


        const data =
            response.data;


        const classes =
            data.classes ||
            data.classrooms ||
            data.results ||
            data.data ||
            [];


        renderClasses(classes);

    } catch (error) {

        console.error(
            'loadMyClasses:',
            error
        );


        container.innerHTML = `

            <div class="empty-state">

                <i class="fa-solid fa-triangle-exclamation"></i>

                <h5>
                    Unable to load classes
                </h5>

                <p>
                    ${escapeHtml(error.message)}
                </p>

            </div>

        `;

        showMessage(
            error.message,
            'danger'
        );

    } finally {

        loading.classList.add('d-none');

    }

}


// ============================================================
// RENDER CLASSES
// ============================================================

function renderClasses(classes) {

    const container =
        document.getElementById(
            'classesContainer'
        );

    const count =
        document.getElementById(
            'classCount'
        );


    count.textContent =
        classes.length;


    if (!classes.length) {

        container.innerHTML = `

            <div class="empty-state">

                <i class="fa-solid fa-chalkboard"></i>

                <h5>
                    No assigned classes
                </h5>

                <p>
                    No classes are assigned to you
                    for this academic year.
                </p>

            </div>

        `;

        return;
    }


    container.innerHTML =
        classes.map(
            classroom =>
                createClassCard(
                    classroom
                )
        ).join('');

}


// ============================================================
// CLASS CARD
// ============================================================

function createClassCard(classroom) {

    const id =
        classroom._id ||
        classroom.id ||
        classroom.classId;

    const sectionId =
        classroom.sectionId ||
        classroom.section?._id ||
        '';


    const className =
        classroom.className ||
        classroom.class?.name ||
        classroom.class?.className ||
        classroom.name ||
        'Class';


    const sectionName =
        classroom.sectionName ||
        classroom.section?.name ||
        classroom.section ||
        '';


    const students =
        classroom.studentCount ||
        classroom.students?.length ||
        classroom.totalStudents ||
        0;


    const subjectName =
        classroom.subjectName ||
        classroom.subject?.name ||
        classroom.subject ||
        'All Subjects';


    return `

        <div class="class-card">

            <div class="class-card-header">

                <div class="class-icon">

                    <i class="fa-solid fa-users"></i>

                </div>

                <span class="result-status status-not_started">

                    Result

                </span>

            </div>


            <div class="class-name">

                ${escapeHtml(className)}

                ${
                    sectionName
                        ? ` - ${escapeHtml(sectionName)}`
                        : ''
                }

            </div>


            <div class="class-section">

                ${escapeHtml(subjectName)}

            </div>


            <div class="class-info">

                <div class="info-box">

                    <small>
                        Students
                    </small>

                    <strong>
                        ${students}
                    </strong>

                </div>


                <div class="info-box">

                    <small>
                        Examination
                    </small>

                    <strong>
                        ${escapeHtml(
                            document.getElementById(
                                'examName'
                            ).value.trim()
                        )}
                    </strong>

                </div>

            </div>


            <button
                class="btn btn-primary w-100"
                onclick="openClassResult('${id}', '${sectionId}')">

                <i class="fa-solid fa-pen-to-square"></i>

                Enter Result

            </button>

        </div>

    `;

}


// ============================================================
// OPEN CLASS RESULT
// ============================================================

async function openClassResult(classId, sectionId) {

    currentClass = classId;
    currentSection = sectionId;


    const academicYear =
        document.getElementById(
            'academicYear'
        ).value;

    const examName =
        document.getElementById(
            'examName'
        ).value.trim();


    if (!examName) {

        showMessage(
            'Please enter examination name.',
            'warning'
        );

        return;
    }

    if (!sectionId) {

        showMessage(
            'Section information missing for this class. Please reload the page and try again.',
            'danger'
        );

        return;
    }


    try {

        showLoadingModal();


        /*
         * GET /staff/class-results/:classId/:sectionId returns a
         * flat DRAFT-shaped object (resultId, class, section, subjects,
         * students...) EVEN when no ClassResult document exists yet
         * (backend auto-builds a draft view from the class roster).
         * We build a displayResult()-compatible object from it directly
         * -- no separate "create" round trip needed just to open a class.
         */

        const url =
            `/staff/class-results/${encodeURIComponent(classId)}/${encodeURIComponent(sectionId)}` +
            `?academicYear=${encodeURIComponent(academicYear)}` +
            `&examName=${encodeURIComponent(examName)}`;


        const response =
            await apiFetch(url);


        if (!response.ok || !response.data) {

            throw new Error(
                response.data?.message ||
                'Unable to load class result'
            );
        }


        const data = response.data;

        const builtResult = {
            _id: data.resultId,
            academicYear: data.academicYear || academicYear,
            examName: data.examName || examName,
            classId: data.class
                ? { _id: data.class.id, name: data.class.name }
                : null,
            sectionId: data.section
                ? { _id: data.section.id, name: data.section.name }
                : null,
            status: data.status || 'DRAFT',
            subjects: data.subjects || [],
            students: data.students || [],
            submittedAt: data.submittedAt || null,
            declaredAt: data.declaredAt || null,
            sendBackReason: data.sendBackReason || ''
        };

        await displayResult(builtResult);

    } catch (error) {

        console.error(
            'openClassResult:',
            error
        );

        hideLoadingModal();

        showMessage(
            error.message,
            'danger'
        );

    }

}


// ============================================================
// CREATE NEW RESULT
// ============================================================

async function createNewResult(
    classId,
    sectionId,
    academicYear,
    examName
) {

    try {

        const response =
            await apiFetch(
                '/staff/class-results',
                {
                    method: 'POST',

                    body: JSON.stringify({

                        classId,

                        sectionId,

                        academicYear,

                        examName

                    })
                }
            );


        if (!response.ok) {

            throw new Error(
                response.data?.message ||
                'Unable to create result'
            );

        }


        const result =
            response.data.result ||
            response.data.data ||
            response.data;


        await displayResult(
            result
        );


    } catch (error) {

        hideLoadingModal();

        console.error(
            'createNewResult:',
            error
        );

        showMessage(
            error.message,
            'danger'
        );

    }

}


// ============================================================
// DISPLAY RESULT
// ============================================================

async function displayResult(result) {

    currentResult =
        result;


    const resultId =
        result._id ||
        result.id;


    document.getElementById(
        'modalTitle'
    ).textContent =
        result.examName ||
        'Enter Result';


    const className =
        result.classId?.name ||
        result.className ||
        'Class';


    const sectionName =
        result.sectionId?.name ||
        result.sectionName ||
        '';


    document.getElementById(
        'modalSubtitle'
    ).textContent =
        `${className}${
            sectionName
                ? ` - ${sectionName}`
                : ''
        }`;


    renderStatus(
        result.status
    );


    renderSubjects(
        result.subjects ||
        []
    );


    renderStudents(
        result.students ||
        []
    );


    updateButtons(
        result.status
    );


    hideLoadingModal();

    resultModal.show();

}


// ============================================================
// STATUS
// ============================================================

function renderStatus(status) {

    const box =
        document.getElementById(
            'resultStatus'
        );


    const messages = {

        DRAFT:
            'Draft result — you can enter or update marks.',

        SUBMITTED:
            'Result submitted successfully and is waiting for admin declaration.',

        UNDER_REVIEW:
            'Result is currently under admin review.',

        SENT_BACK:
            'Result was sent back by admin. Please correct the marks and submit again.',

        DECLARED:
            'Result has been declared. Editing is disabled.'

    };


    box.textContent =
        messages[status] ||
        'Result is ready for entry.';


    box.className =
        'status-banner mb-3';


    if (status === 'SENT_BACK') {

        box.classList.add(
            'alert',
            'alert-danger'
        );

    }

    else if (status === 'DECLARED') {

        box.classList.add(
            'alert',
            'alert-success'
        );

    }

    else if (status === 'SUBMITTED') {

        box.classList.add(
            'alert',
            'alert-info'
        );

    }

}


// ============================================================
// SUBJECTS
// ============================================================

function renderSubjects(subjects) {

    const container =
        document.getElementById(
            'subjectsContainer'
        );


    if (!subjects.length) {

        container.innerHTML = `

            <div class="text-muted">

                No subjects found.

            </div>

        `;

        return;
    }


    container.innerHTML =
        subjects.map(
            subject => {

                const name =
                    subject.subjectName ||
                    subject.name ||
                    'Subject';


                const maxMarks =
                    subject.maxMarks ||
                    100;


                return `

                    <div class="subject-item">

                        <strong>
                            ${escapeHtml(name)}
                        </strong>

                        <span>
                            Max: ${maxMarks}
                        </span>

                    </div>

                `;

            }
        ).join('');

}


// ============================================================
// STUDENTS TABLE
// ============================================================

function renderStudents(students) {

    const head =
        document.getElementById(
            'studentsHead'
        );

    const body =
        document.getElementById(
            'studentsBody'
        );

    const count =
        document.getElementById(
            'studentCount'
        );


    count.textContent =
        `${students.length} Students`;


    if (!students.length) {

        head.innerHTML = '';

        body.innerHTML = `

            <tr>

                <td
                    colspan="10"
                    class="text-center text-muted py-4">

                    No students found.

                </td>

            </tr>

        `;

        return;
    }


    /*
     * Get subjects from first student.
     */

    const subjects =
        students[0].subjects ||
        [];


    // --------------------------------------------------------
    // TABLE HEADER
    // --------------------------------------------------------

    head.innerHTML = `

        <tr>

            <th>
                #
            </th>

            <th>
                Student
            </th>

            <th>
                Roll No.
            </th>

            ${
                subjects.map(
                    subject => `

                        <th>

                            ${escapeHtml(
                                subject.subjectName ||
                                subject.name ||
                                'Subject'
                            )}

                            <br>

                            <small>
                                / ${subject.maxMarks || 100}
                            </small>

                        </th>

                    `
                ).join('')
            }

            <th>
                Total
            </th>

            <th>
                %
            </th>

            <th>
                Grade
            </th>

        </tr>

    `;


    // --------------------------------------------------------
    // TABLE BODY
    // --------------------------------------------------------

    body.innerHTML =
        students.map(
            (student, index) => {

                const studentSubjects =
                    student.subjects ||
                    [];


                return `

                    <tr>

                        <td>
                            ${index + 1}
                        </td>

                        <td>

                            <strong>
                                ${escapeHtml(
                                    student.studentName ||
                                    student.name ||
                                    'Student'
                                )}
                            </strong>

                        </td>

                        <td>
                            ${escapeHtml(
                                student.rollNumber ||
                                student.rollNo ||
                                '-'
                            )}
                        </td>


                        ${
                            subjects.map(
                                subject => {

                                    const existing =
                                        studentSubjects.find(
                                            item =>
                                                String(
                                                    item.subjectId ||
                                                    item.subjectName ||
                                                    ''
                                                ) ===
                                                String(
                                                    subject.subjectId ||
                                                    subject._id ||
                                                    subject.subjectName ||
                                                    subject.name ||
                                                    ''
                                                )
                                        );


                                    const value =
                                        existing?.marksObtained ??
                                        '';


                                    const max =
                                        subject.maxMarks ||
                                        existing?.maxMarks ||
                                        100;


                                    return `

                                        <td>

                                            <input
                                                type="number"
                                                class="marks-input"
                                                data-student-id="${
                                                    student.studentId ||
                                                    student._id ||
                                                    student.id
                                                }"
                                                data-subject-id="${
                                                    subject.subjectId ||
                                                    subject._id ||
                                                    subject.id ||
                                                    subject.subjectName ||
                                                    subject.name
                                                }"
                                                data-max="${
                                                    max
                                                }"
                                                value="${
                                                    value
                                                }"
                                                min="0"
                                                max="${
                                                    max
                                                }"
                                                step="0.01">

                                        </td>

                                    `;

                                }
                            ).join('')
                        }


                        <td class="student-total">
                            ${student.totalMarks || 0}
                        </td>

                        <td class="student-percentage">
                            ${student.percentage || 0}%
                        </td>

                        <td class="student-grade">
                            ${student.grade || '-'}
                        </td>

                    </tr>

                `;

            }
        ).join('');


    attachMarksEvents();

}


// ============================================================
// MARKS EVENTS
// ============================================================

function attachMarksEvents() {

    const inputs =
        document.querySelectorAll(
            '.marks-input'
        );


    inputs.forEach(
        input => {

            input.addEventListener(
                'input',
                updateStudentRow
            );

        }
    );

}


// ============================================================
// UPDATE STUDENT ROW
// ============================================================

function updateStudentRow(event) {

    const input =
        event.target;


    const row =
        input.closest('tr');


    if (!row) {
        return;
    }


    const inputs =
        row.querySelectorAll(
            '.marks-input'
        );


    let total = 0;

    let maxTotal = 0;


    inputs.forEach(
        item => {

            const marks =
                Number(item.value);


            const max =
                Number(
                    item.dataset.max ||
                    100
                );


            if (
                Number.isFinite(marks)
            ) {

                total += marks;

            }


            maxTotal += max;

        }
    );


    const percentage =
        maxTotal > 0
            ? (
                total /
                maxTotal *
                100
            )
            : 0;


    const grade =
        calculateGrade(
            percentage
        );


    const totalCell =
        row.querySelector(
            '.student-total'
        );


    const percentageCell =
        row.querySelector(
            '.student-percentage'
        );


    const gradeCell =
        row.querySelector(
            '.student-grade'
        );


    if (totalCell) {

        totalCell.textContent =
            total;

    }


    if (percentageCell) {

        percentageCell.textContent =
            `${percentage.toFixed(2)}%`;

    }


    if (gradeCell) {

        gradeCell.textContent =
            grade;

    }

}


// ============================================================
// GRADE
// ============================================================

function calculateGrade(percentage) {

    if (percentage >= 90) return 'A+';

    if (percentage >= 80) return 'A';

    if (percentage >= 70) return 'B+';

    if (percentage >= 60) return 'B';

    if (percentage >= 50) return 'C';

    if (percentage >= 35) return 'D';

    return 'F';

}


// ============================================================
// SAVE RESULT
// ============================================================

async function saveResult() {

    if (!currentResult) {

        showMessage(
            'No result selected.',
            'danger'
        );

        return;
    }


    const resultId =
        currentResult._id ||
        currentResult.id;


    const status =
        currentResult.status;


    if (
        status === 'SUBMITTED' ||
        status === 'UNDER_REVIEW' ||
        status === 'DECLARED'
    ) {

        showMessage(
            'This result cannot be edited in its current status.',
            'warning'
        );

        return;
    }


    const students =
        collectStudentMarks();


    if (!students) {
        return;
    }


    const button =
        document.getElementById(
            'saveBtn'
        );


    button.disabled = true;

    button.innerHTML =
        '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';


    try {

        /*
         * There is no PUT /class-results/:id route -- saveClassResult
         * (POST /class-results) is an upsert: it finds the existing
         * ClassResult by teacher+class+section+exam+year and updates
         * it, or creates it if it doesn't exist yet. So "Save Record"
         * uses the SAME endpoint as first-time creation, just with the
         * current subjects + freshly collected marks attached.
         */

        const classIdValue =
            currentResult.classId?._id ||
            currentResult.classId;

        const sectionIdValue =
            currentResult.sectionId?._id ||
            currentResult.sectionId;

        const subjectsPayload =
            (currentResult.subjects || []).map(
                (subject) => ({
                    subjectId:
                        subject.subjectId ||
                        subject._id,
                    maxMarks:
                        subject.maxMarks || 100
                })
            );

        const response =
            await apiFetch(
                '/staff/class-results',
                {
                    method: 'POST',

                    body: JSON.stringify({

                        academicYear: currentResult.academicYear,
                        examName: currentResult.examName,
                        classId: classIdValue,
                        sectionId: sectionIdValue,
                        subjects: subjectsPayload,
                        students

                    })
                }
            );


        if (!response.ok) {

            throw new Error(
                response.data?.message ||
                'Unable to save result'
            );

        }


        const updated =
            response.data.result ||
            response.data.data ||
            response.data;


        currentResult =
            updated;


        showMessage(
            'Result saved successfully.',
            'success'
        );


        updateButtons(
            currentResult.status
        );


    } catch (error) {

        console.error(
            'saveResult:',
            error
        );

        showMessage(
            error.message,
            'danger'
        );

    } finally {

        button.disabled = false;

        button.innerHTML =
            '<i class="fa-solid fa-floppy-disk"></i> Save Record';

    }

}


// ============================================================
// COLLECT STUDENT MARKS
// ============================================================

function collectStudentMarks() {

    if (!currentResult?.students) {

        showMessage(
            'Student data is missing.',
            'danger'
        );

        return null;
    }


    const rows =
        document.querySelectorAll(
            '#studentsBody tr'
        );


    const students =
        [];


    rows.forEach(
        (row, index) => {

            const original =
                currentResult.students[index];


            if (!original) {
                return;
            }


            const studentId =
                original.studentId ||
                original._id ||
                original.id;


            const subjects =
                [];


            row.querySelectorAll(
                '.marks-input'
            ).forEach(
                input => {

                    const value =
                        input.value.trim();


                    const marks =
                        value === ''
                            ? null
                            : Number(value);


                    const max =
                        Number(
                            input.dataset.max ||
                            100
                        );


                    if (
                        marks !== null &&
                        (
                            !Number.isFinite(marks) ||
                            marks < 0 ||
                            marks > max
                        )
                    ) {

                        throw new Error(
                            `Invalid marks for student ${index + 1}`
                        );

                    }


                    subjects.push({

                        subjectId:
                            input.dataset.subjectId,

                        marksObtained:
                            marks,

                        maxMarks:
                            max

                    });

                }
            );


            students.push({

                studentId,

                subjects

            });

        }
    );


    return students;

}


// ============================================================
// SUBMIT RESULT
// ============================================================

async function submitResult() {

    if (!currentResult) {

        showMessage(
            'No result selected.',
            'danger'
        );

        return;
    }


    const status =
        currentResult.status;


    if (
        status === 'SUBMITTED'
    ) {

        showMessage(
            'Result is already submitted.',
            'info'
        );

        return;
    }


    if (
        status === 'UNDER_REVIEW'
    ) {

        showMessage(
            'Result is already under review.',
            'info'
        );

        return;
    }


    if (
        status === 'DECLARED'
    ) {

        showMessage(
            'Result has already been declared.',
            'warning'
        );

        return;
    }


    const students =
        collectStudentMarks();


    if (!students) {
        return;
    }


    const emptyMarks =
        students.some(
            student =>
                student.subjects.some(
                    subject =>
                        subject.marksObtained === null
                )
        );


    if (emptyMarks) {

        showMessage(
            'Please enter marks for all subjects before submitting.',
            'warning'
        );

        return;
    }


    const confirmed =
        confirm(
            'Are you sure you want to submit this result for admin declaration?'
        );


    if (!confirmed) {
        return;
    }


    const resultId =
        currentResult._id ||
        currentResult.id;


    const button =
        document.getElementById(
            'submitBtn'
        );


    button.disabled = true;

    button.innerHTML =
        '<i class="fa-solid fa-spinner fa-spin"></i> Submitting...';


    try {

        /*
         * First save latest marks (upsert via POST, same as saveResult()).
         */

        const classIdValue =
            currentResult.classId?._id ||
            currentResult.classId;

        const sectionIdValue =
            currentResult.sectionId?._id ||
            currentResult.sectionId;

        const subjectsPayload =
            (currentResult.subjects || []).map(
                (subject) => ({
                    subjectId:
                        subject.subjectId ||
                        subject._id,
                    maxMarks:
                        subject.maxMarks || 100
                })
            );

        const saveResponse =
            await apiFetch(
                '/staff/class-results',
                {
                    method: 'POST',

                    body: JSON.stringify({

                        academicYear: currentResult.academicYear,
                        examName: currentResult.examName,
                        classId: classIdValue,
                        sectionId: sectionIdValue,
                        subjects: subjectsPayload,
                        students

                    })
                }
            );


        if (!saveResponse.ok) {

            throw new Error(
                saveResponse.data?.message ||
                'Unable to save marks'
            );

        }

        // The upsert response carries the authoritative resultId,
        // important the very first time this class result is created.
        const savedResult =
            saveResponse.data.result ||
            saveResponse.data.data ||
            saveResponse.data;

        const finalResultId =
            savedResult._id ||
            savedResult.id ||
            resultId;


        /*
         * Then submit.
         */

        const submitResponse =
            await apiFetch(
                `/staff/class-results/${finalResultId}/submit`,
                {
                    method: 'POST'
                }
            );


        if (!submitResponse.ok) {

            throw new Error(
                submitResponse.data?.message ||
                'Unable to submit result'
            );

        }


        currentResult =
            submitResponse.data.result ||
            submitResponse.data.data ||
            {
                ...currentResult,
                status: 'SUBMITTED'
            };


        renderStatus(
            currentResult.status
        );


        updateButtons(
            currentResult.status
        );


        showMessage(
            'Result submitted successfully for admin declaration.',
            'success'
        );


    } catch (error) {

        console.error(
            'submitResult:',
            error
        );

        showMessage(
            error.message,
            'danger'
        );

    } finally {

        button.disabled = false;

        button.innerHTML =
            '<i class="fa-solid fa-paper-plane"></i> Submit for Declaration';

    }

}


// ============================================================
// BUTTON STATE
// ============================================================

function updateButtons(status) {

    const saveBtn =
        document.getElementById(
            'saveBtn'
        );

    const submitBtn =
        document.getElementById(
            'submitBtn'
        );


    const editable =
        status === 'DRAFT' ||
        status === 'SENT_BACK';


    saveBtn.disabled =
        !editable;


    submitBtn.disabled =
        !editable;


    document
        .querySelectorAll(
            '.marks-input'
        )
        .forEach(
            input => {

                input.disabled =
                    !editable;

            }
        );


    if (status === 'SENT_BACK') {

        submitBtn.innerHTML =
            '<i class="fa-solid fa-paper-plane"></i> Resubmit for Declaration';

    } else {

        submitBtn.innerHTML =
            '<i class="fa-solid fa-paper-plane"></i> Submit for Declaration';

    }

}


// ============================================================
// API HELPER
// ============================================================

async function apiFetch(
    endpoint,
    options = {}
) {

    const token =
        localStorage.getItem(
            'token'
        ) ||
        localStorage.getItem(
            'authToken'
        );


    const headers = {

        'Content-Type':
            'application/json',

        ...(options.headers || {})

    };


    if (token) {

        headers.Authorization =
            `Bearer ${token}`;

    }


    const response =
        await fetch(
            `${API_BASE_URL}${endpoint}`,
            {
                ...options,
                headers
            }
        );


    let data = {};


    try {

        data =
            await response.json();

    } catch {

        data = {};

    }


    return {

        ok:
            response.ok,

        status:
            response.status,

        data

    };

}


// ============================================================
// MESSAGE
// ============================================================

function showMessage(
    message,
    type = 'info'
) {

    const box =
        document.getElementById(
            'messageBox'
        );


    box.className =
        `alert alert-${type}`;


    box.textContent =
        message;


    box.classList.remove(
        'd-none'
    );


    setTimeout(
        () => {

            box.classList.add(
                'd-none'
            );

        },
        4000
    );

}


// ============================================================
// MODAL LOADING
// ============================================================

function showLoadingModal() {

    document.getElementById(
        'modalTitle'
    ).textContent =
        'Loading Result...';


    document.getElementById(
        'modalSubtitle'
    ).textContent =
        'Please wait';


    document.getElementById(
        'resultStatus'
    ).innerHTML =
        '<i class="fa-solid fa-spinner fa-spin"></i> Loading...';


    document.getElementById(
        'subjectsContainer'
    ).innerHTML = '';


    document.getElementById(
        'studentsBody'
    ).innerHTML = '';

}


// ============================================================
// HIDE LOADING MODAL
// ============================================================

function hideLoadingModal() {

    // Nothing required.
    // Kept as a separate function for readability.

}


// ============================================================
// SIDEBAR
// ============================================================

function toggleSidebar() {

    const sidebar =
        document.querySelector(
            '.sidebar'
        );


    sidebar.classList.toggle(
        'show'
    );

}


// ============================================================
// LOGOUT
// ============================================================

function logout() {

    localStorage.removeItem(
        'token'
    );

    localStorage.removeItem(
        'authToken'
    );

    localStorage.removeItem(
        'user'
    );

    localStorage.removeItem(
        'staff'
    );


    window.location.href =
        'login.html';

}


// ============================================================
// HTML ESCAPE
// ============================================================

function escapeHtml(value) {

    if (
        value === null ||
        value === undefined
    ) {
        return '';
    }


    return String(value)
        .replace(
            /&/g,
            '&amp;'
        )
        .replace(
            /</g,
            '&lt;'
        )
        .replace(
            />/g,
            '&gt;'
        )
        .replace(
            /"/g,
            '&quot;'
        )
        .replace(
            /'/g,
            '&#039;'
        );

}