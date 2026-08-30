const mongoose = require('mongoose');

const ClassTeacher = require('../models/ClassTeacher');
const ClassResult = require('../models/ClassResult');
const Student = require('../models/Student');
const Staff = require('../models/Staff');
const Subject = require('../models/Subject');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const Exam = require('../models/Exam');
const TeacherClass = require('../models/TeacherClass');

// ============================================================
// HELPERS
// ============================================================

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}


// ------------------------------------------------------------
// Current logged-in staff
// ------------------------------------------------------------

async function currentStaff(req) {
  const userId = req.user?.userId;

  if (!userId) {
    return null;
  }

  return Staff.findOne({ userId });
}


// ------------------------------------------------------------
// Find students of class + section
// ------------------------------------------------------------

async function getRoster(classId, sectionId, classDoc, sectionDoc) {
  const filters = [
    {
      classId,
      sectionObjectId: sectionId
    },

    {
      classId,
      sectionId: sectionDoc.name
    },

    {
      classId,
      section: sectionDoc.name
    },

    {
      class: classDoc.name,
      section: sectionDoc.name
    },

    {
      class: classDoc.name,
      sectionId: sectionDoc.name
    }
  ];

  return Student.find({
    $or: filters
  })
    .populate('userId', 'name email')
    .sort({
      rollNo: 1,
      rollNumber: 1
    });
}


// ------------------------------------------------------------
// Verify teacher owns this class + section
// ------------------------------------------------------------

async function verifyClassTeacher(staffId, classId, sectionId) {

  // Direct ClassTeacher assignment
  const classTeacher =
    await ClassTeacher.exists({
      staffId,
      classId,
      sectionId
    });

  if (classTeacher) {
    return true;
  }


  // Approved TeacherClass assignment
  const teacherClass =
    await TeacherClass.exists({
      teacherId: staffId,
      classId,
      sectionId,
      status: 'Active',
      approvalStatus: 'APPROVED'
    });

  return !!teacherClass;
}


// ------------------------------------------------------------
// Grade calculation
// ------------------------------------------------------------

function calculateGrade(percentage) {
  if (percentage >= 90) return 'A+';
  if (percentage >= 80) return 'A';
  if (percentage >= 70) return 'B+';
  if (percentage >= 60) return 'B';
  if (percentage >= 50) return 'C';
  if (percentage >= 35) return 'D';

  return 'F';
}


// ------------------------------------------------------------
// Student result calculation
// ------------------------------------------------------------

function calculateStudentResult(student) {
  let totalMarks = 0;
  let totalMaxMarks = 0;

  for (const subject of student.subjects || []) {
    const marks =
      subject.marksObtained === null ||
      subject.marksObtained === undefined ||
      subject.marksObtained === ''
        ? 0
        : Number(subject.marksObtained);

    const maxMarks = Number(subject.maxMarks || 100);

    totalMarks += marks;
    totalMaxMarks += maxMarks;
  }

  const percentage =
    totalMaxMarks > 0
      ? Number(((totalMarks / totalMaxMarks) * 100).toFixed(2))
      : 0;

  const grade = calculateGrade(percentage);

  return {
    totalMarks,
    totalMaxMarks,
    percentage,
    grade,
    resultStatus:
      percentage >= 35 ? 'PASS' : 'FAIL'
  };
}


// ------------------------------------------------------------
// Class summary
// ------------------------------------------------------------

function calculateClassSummary(students) {
  if (!students.length) {
    return {
      totalStudents: 0,
      passedStudents: 0,
      failedStudents: 0,
      classAveragePercentage: 0,
      highestPercentage: 0,
      lowestPercentage: 0
    };
  }

  const percentages = students.map(
    student => Number(student.percentage || 0)
  );

  const passedStudents = students.filter(
    student => student.resultStatus === 'PASS'
  ).length;

  const failedStudents =
    students.length - passedStudents;

  const totalPercentage = percentages.reduce(
    (sum, value) => sum + value,
    0
  );

  return {
    totalStudents: students.length,

    passedStudents,

    failedStudents,

    classAveragePercentage:
      Number(
        (totalPercentage / students.length).toFixed(2)
      ),

    highestPercentage:
      Number(Math.max(...percentages).toFixed(2)),

    lowestPercentage:
      Number(Math.min(...percentages).toFixed(2))
  };
}


// ============================================================
// 1. GET MY ASSIGNED CLASSES
// ============================================================
//
// GET
// /api/staff/class-results/my-classes
//
// Query:
// ?academicYear=2025-2026&examName=Final Exam
//
// ============================================================

exports.getMyClasses = async (req, res) => {
  try {
    const staff = await currentStaff(req);

    if (!staff) {
      return res.status(404).json({
        message: 'Staff profile not found'
      });
    }

    const academicYear =
      req.query.academicYear || '2025-2026';

    const examName =
      String(req.query.examName || '').trim();


    // --------------------------------------------------------
    // Only Class Teacher assigned classes
    // --------------------------------------------------------

    const classTeacherassignments =
  await ClassTeacher.find({
    staffId: staff._id
  })
    .populate('classId', 'name')
    .populate('sectionId', 'name')
    .lean();


// ------------------------------------------------------------
// Also include approved TeacherClass assignments
// ------------------------------------------------------------

const teacherClasses =
  await TeacherClass.find({
    teacherId: staff._id,
    status: 'Active'
  })
    .populate('classId', 'name')
    .populate('sectionId', 'name')
    .lean();


// Convert TeacherClass records to the same assignment format
const teacherClassAssignments =
  teacherClasses
    .filter(item =>
      item.classId &&
      item.sectionId
    )
    .map(item => ({
      staffId: staff._id,
      classId: item.classId,
      sectionId: item.sectionId
    }));


// Combine both sources
const allAssignments = [
  ...classTeacherassignments,
  ...teacherClassAssignments
];


// Remove duplicate class + section combinations
const uniqueAssignments = Array.from(
  new Map(
    allAssignments.map(item => [
      `${item.classId._id}_${item.sectionId._id}`,
      item
    ])
  ).values()
);


   const validAssignments =
  uniqueAssignments.filter(
    item =>
      item.classId &&
      item.sectionId
  );

    if (!validAssignments.length) {
      return res.json({
        classes: [],
        message:
          'You are not assigned as Class Teacher for any class.'
      });
    }


    // --------------------------------------------------------
    // Build response
    // --------------------------------------------------------

    const classes =
      await Promise.all(
        validAssignments.map(async assignment => {

          const classId =
            assignment.classId._id;

          const sectionId =
            assignment.sectionId._id;


          const students =
            await getRoster(
              classId,
              sectionId,
              assignment.classId,
              assignment.sectionId
            );


          let result = null;


          if (examName) {
            result =
              await ClassResult.findOne({
                academicYear,
                examName,
                classId,
                sectionId
              }).lean();
          }


          let enteredCount = 0;


          if (result?.students) {

            enteredCount =
              result.students.filter(
                student =>
                  student.subjects?.some(
                    subject =>
                      subject.marksObtained !== null &&
                      subject.marksObtained !== undefined
                  )
              ).length;
          }


          return {
            classId,
            className:
              assignment.classId.name,

            sectionId,
            sectionName:
              assignment.sectionId.name,

            studentCount:
              students.length,

            resultId:
              result?._id || null,

            status:
              result?.status || 'NOT_STARTED',

            enteredCount,

            submittedAt:
              result?.submittedAt || null,

            declaredAt:
              result?.declaredAt || null
          };
        })
      );


    return res.json({
      academicYear,
      examName,
      classes
    });

  } catch (error) {

    console.error(
      'getMyClasses error:',
      error
    );

    return res.status(500).json({
      message:
        error.message || 'Server error'
    });
  }
};


// ============================================================
// 2. GET CLASS SUBJECTS
// ============================================================
//
// GET
// /api/staff/class-results/subjects
//
// Query:
// ?classId=XXX&sectionId=XXX
//
// ============================================================

exports.getClassSubjects = async (req, res) => {
  try {

    const {
      classId,
      sectionId
    } = req.query;


    if (
      !classId ||
      !sectionId
    ) {
      return res.status(400).json({
        message:
          'classId and sectionId are required'
      });
    }


    if (
      !isValidObjectId(classId) ||
      !isValidObjectId(sectionId)
    ) {
      return res.status(400).json({
        message:
          'Invalid classId or sectionId'
      });
    }


    const staff =
      await currentStaff(req);


    if (!staff) {
      return res.status(404).json({
        message:
          'Staff profile not found'
      });
    }


    const allowed =
      await verifyClassTeacher(
        staff._id,
        classId,
        sectionId
      );


    if (!allowed) {
      return res.status(403).json({
        message:
          'You are not assigned to this class'
      });
    }


    const subjects =
      await Subject.find()
        .sort({ name: 1 })
        .lean();


    return res.json({
      subjects
    });

  } catch (error) {

    console.error(
      'getClassSubjects error:',
      error
    );

    return res.status(500).json({
      message:
        error.message || 'Server error'
    });
  }
};


// ============================================================
// 3. GET STUDENTS + EXISTING MARKS
// ============================================================
//
// GET
// /api/staff/class-results/:classId/:sectionId
//
// Query:
// ?academicYear=2025-2026&examName=Final Exam
//
// ============================================================

exports.getClassResult = async (req, res) => {
  try {

    const {
      classId,
      sectionId
    } = req.params;


    const academicYear =
      req.query.academicYear ||
      '2025-2026';

    const examName =
      String(
        req.query.examName || ''
      ).trim();


    if (
      !classId ||
      !sectionId ||
      !examName
    ) {
      return res.status(400).json({
        message:
          'classId, sectionId and examName are required'
      });
    }


    if (
      !isValidObjectId(classId) ||
      !isValidObjectId(sectionId)
    ) {
      return res.status(400).json({
        message:
          'Invalid classId or sectionId'
      });
    }


    const staff =
      await currentStaff(req);


    if (!staff) {
      return res.status(404).json({
        message:
          'Staff profile not found'
      });
    }


    // --------------------------------------------------------
    // Security
    // --------------------------------------------------------

    const allowed =
      await verifyClassTeacher(
        staff._id,
        classId,
        sectionId
      );


    if (!allowed) {
      return res.status(403).json({
        message:
          'You are not assigned as Class Teacher for this class'
      });
    }


    // --------------------------------------------------------
    // Get class + section
    // --------------------------------------------------------

    const [
      classDoc,
      sectionDoc
    ] = await Promise.all([
      ClassModel.findById(classId).lean(),
      Section.findById(sectionId).lean()
    ]);


    if (!classDoc) {
      return res.status(404).json({
        message: 'Class not found'
      });
    }


    if (!sectionDoc) {
      return res.status(404).json({
        message: 'Section not found'
      });
    }


    if (
      String(sectionDoc.classId) !==
      String(classId)
    ) {
      return res.status(400).json({
        message:
          'Section does not belong to this class'
      });
    }


    // --------------------------------------------------------
    // Students
    // --------------------------------------------------------

    const students =
      await getRoster(
        classId,
        sectionId,
        classDoc,
        sectionDoc
      );


    // --------------------------------------------------------
    // Existing result
    // --------------------------------------------------------

    const result =
      await ClassResult.findOne({
        academicYear,
        examName,
        classId,
        sectionId
      }).lean();


    // --------------------------------------------------------
    // Subjects
    // --------------------------------------------------------

    let subjects = [];


    if (result?.subjectList?.length) {

      subjects =
        result.subjectList;

    } else {

      subjects =
        await Subject.find()
          .sort({ name: 1 })
          .lean();
    }


    // --------------------------------------------------------
    // Prepare students
    // --------------------------------------------------------

    const existingStudents =
      new Map();


    if (result?.students) {

      for (const student of result.students) {

        existingStudents.set(
          String(student.studentId),
          student
        );
      }
    }


    const studentList =
      students.map(student => {

        const existing =
          existingStudents.get(
            String(student._id)
          );


        return {
          studentId:
            student._id,

          rollNo:
            student.rollNo ||
            student.rollNumber ||
            '',

          studentName:
            student.userId?.name ||
            'Unknown Student',

          subjects:
            existing?.subjects || [],

          totalMarks:
            existing?.totalMarks || 0,

          totalMaxMarks:
            existing?.totalMaxMarks || 0,

          percentage:
            existing?.percentage || 0,

          grade:
            existing?.grade || '',

          resultStatus:
            existing?.resultStatus ||
            'PENDING'
        };
      });


    return res.json({

      resultId:
        result?._id || null,

      academicYear,

      examName,

      class: {
        id: classDoc._id,
        name: classDoc.name
      },

      section: {
        id: sectionDoc._id,
        name: sectionDoc.name
      },

      status:
        result?.status ||
        'DRAFT',

      students:
        studentList,

      subjects,

      submittedAt:
        result?.submittedAt || null,

      declaredAt:
        result?.declaredAt || null,

      sendBackReason:
        result?.sendBackReason || ''
    });

  } catch (error) {

    console.error(
      'getClassResult error:',
      error
    );

    return res.status(500).json({
      message:
        error.message || 'Server error'
    });
  }
};


// ============================================================
// 4. SAVE MARKS / CREATE RESULT
// ============================================================
//
// POST
// /api/staff/class-results
//
// Body:
//
// {
//   academicYear: "2025-2026",
//   examName: "Final Exam",
//   classId: "...",
//   sectionId: "...",
//   subjects: [...],
//   students: [...]
// }
//
// ============================================================

exports.saveClassResult = async (req, res) => {
  try {

    const {
      academicYear = '2025-2026',
      examName,
      examId,
      classId,
      sectionId,
      subjects = [],
      students = []
    } = req.body;


    // --------------------------------------------------------
    // Validation
    // --------------------------------------------------------

    if (
      !examName ||
      !classId ||
      !sectionId
    ) {
      return res.status(400).json({
        message:
          'examName, classId and sectionId are required'
      });
    }


    if (
      !Array.isArray(subjects) ||
      !Array.isArray(students)
    ) {
      return res.status(400).json({
        message:
          'subjects and students must be arrays'
      });
    }


    if (
      !isValidObjectId(classId) ||
      !isValidObjectId(sectionId)
    ) {
      return res.status(400).json({
        message:
          'Invalid classId or sectionId'
      });
    }


    // --------------------------------------------------------
    // Current staff
    // --------------------------------------------------------

    const staff =
      await currentStaff(req);


    if (!staff) {
      return res.status(404).json({
        message:
          'Staff profile not found'
      });
    }


    // --------------------------------------------------------
    // Teacher ownership
    // --------------------------------------------------------

    const allowed =
      await verifyClassTeacher(
        staff._id,
        classId,
        sectionId
      );


    if (!allowed) {
      return res.status(403).json({
        message:
          'You are not assigned as Class Teacher for this class'
      });
    }


    // --------------------------------------------------------
    // Class + Section
    // --------------------------------------------------------

    const [
      classDoc,
      sectionDoc
    ] = await Promise.all([
      ClassModel.findById(classId),
      Section.findById(sectionId)
    ]);


    if (!classDoc) {
      return res.status(404).json({
        message: 'Class not found'
      });
    }


    if (!sectionDoc) {
      return res.status(404).json({
        message: 'Section not found'
      });
    }


    if (
      String(sectionDoc.classId) !==
      String(classId)
    ) {
      return res.status(400).json({
        message:
          'Section does not belong to selected class'
      });
    }


    // --------------------------------------------------------
    // Actual class students
    // --------------------------------------------------------

    const rosterStudents =
      await getRoster(
        classId,
        sectionId,
        classDoc,
        sectionDoc
      );


    const rosterMap =
      new Map(
        rosterStudents.map(
          student => [
            String(student._id),
            student
          ]
        )
      );


    // --------------------------------------------------------
    // Validate subjects
    // --------------------------------------------------------

    const normalizedSubjects = [];


    for (const subject of subjects) {

      if (!subject.subjectId) {
        return res.status(400).json({
          message:
            'Every subject must have subjectId'
        });
      }


      if (
        !isValidObjectId(
          subject.subjectId
        )
      ) {
        return res.status(400).json({
          message:
            'Invalid subjectId'
        });
      }


      const dbSubject =
        await Subject.findById(
          subject.subjectId
        ).lean();


      if (!dbSubject) {
        return res.status(400).json({
          message:
            'Subject not found'
        });
      }


      const maxMarks =
        Number(subject.maxMarks || 100);


      if (
        !Number.isFinite(maxMarks) ||
        maxMarks <= 0
      ) {
        return res.status(400).json({
          message:
            `Invalid max marks for ${dbSubject.name}`
        });
      }


      normalizedSubjects.push({
        subjectId:
          dbSubject._id,

        subjectName:
          dbSubject.name,

        maxMarks
      });
    }


    // --------------------------------------------------------
    // Validate duplicate subjects
    // --------------------------------------------------------

    const subjectIds =
      normalizedSubjects.map(
        subject =>
          String(subject.subjectId)
      );


    if (
      new Set(subjectIds).size !==
      subjectIds.length
    ) {
      return res.status(400).json({
        message:
          'Duplicate subjects are not allowed'
      });
    }


    // --------------------------------------------------------
    // Existing result
    // --------------------------------------------------------

    let result =
      await ClassResult.findOne({
        academicYear,
        examName,
        classId,
        sectionId
      });


    // --------------------------------------------------------
    // Do not edit final result
    // --------------------------------------------------------

    if (
      result &&
      result.status === 'DECLARED'
    ) {
      return res.status(400).json({
        message:
          'Declared result cannot be edited'
      });
    }


    // --------------------------------------------------------
    // Do not overwrite result under review
    // --------------------------------------------------------

    if (
      result &&
      result.status === 'UNDER_REVIEW'
    ) {
      return res.status(400).json({
        message:
          'Result is currently under admin review'
      });
    }


    // --------------------------------------------------------
    // Existing student data
    // --------------------------------------------------------

    const oldStudents =
      new Map();


    if (result?.students) {

      for (
        const student of result.students
      ) {

        oldStudents.set(
          String(student.studentId),
          student
        );
      }
    }


    // --------------------------------------------------------
    // Build students
    // --------------------------------------------------------

    const normalizedStudents = [];


    for (const studentData of students) {

      const studentId =
        String(
          studentData.studentId || ''
        );


      if (!rosterMap.has(studentId)) {
        return res.status(400).json({
          message:
            'Student does not belong to selected class'
        });
      }


      const student =
        rosterMap.get(studentId);


      const enteredSubjects =
        Array.isArray(
          studentData.subjects
        )
          ? studentData.subjects
          : [];


      const subjectMap =
        new Map(
          enteredSubjects.map(
            item => [
              String(item.subjectId),
              item
            ]
          )
        );


      const studentSubjects =
        normalizedSubjects.map(
          subject => {

            const entered =
              subjectMap.get(
                String(subject.subjectId)
              );


            let marks = null;


            if (
              entered &&
              entered.marksObtained !== '' &&
              entered.marksObtained !== null &&
              entered.marksObtained !== undefined
            ) {

              marks =
                Number(
                  entered.marksObtained
                );


              if (
                !Number.isFinite(marks)
              ) {
                throw new Error(
                  `Invalid marks for ${student.userId?.name || student.rollNo}`
                );
              }


              if (
                marks < 0 ||
                marks > subject.maxMarks
              ) {
                throw new Error(
                  `Marks for ${
                    student.userId?.name ||
                    student.rollNo
                  } must be between 0 and ${subject.maxMarks}`
                );
              }
            }


            return {

              subjectId:
                subject.subjectId,

              subjectName:
                subject.subjectName,

              maxMarks:
                subject.maxMarks,

              marksObtained:
                marks,

              remarks:
                String(
                  entered?.remarks || ''
                ).trim()
            };
          }
        );


      const oldStudent =
        oldStudents.get(studentId);


      const studentResult = {

        studentId:
          student._id,

        rollNo:
          student.rollNo ||
          student.rollNumber ||
          '',

        studentName:
          student.userId?.name ||
          oldStudent?.studentName ||
          '',

        subjects:
          studentSubjects,

        totalMarks: 0,

        totalMaxMarks: 0,

        percentage: 0,

        grade: '',

        resultStatus: 'PENDING'
      };


      const calculated =
        calculateStudentResult(
          studentResult
        );


      studentResult.totalMarks =
        calculated.totalMarks;

      studentResult.totalMaxMarks =
        calculated.totalMaxMarks;

      studentResult.percentage =
        calculated.percentage;

      studentResult.grade =
        calculated.grade;

      studentResult.resultStatus =
        calculated.resultStatus;


      normalizedStudents.push(
        studentResult
      );
    }


    // --------------------------------------------------------
    // Create / Update
    // --------------------------------------------------------

    if (!result) {

      result =
        new ClassResult({

          academicYear,

          examId:
            examId &&
            isValidObjectId(examId)
              ? examId
              : null,

          examName,

          classId,

          sectionId,

          subjectList:
            normalizedSubjects,

          teacherId:
            staff._id,

          students:
            normalizedStudents,

          status:
            'DRAFT'
        });

    } else {

      result.examId =
        examId &&
        isValidObjectId(examId)
          ? examId
          : result.examId;

      result.subjectList =
        normalizedSubjects;

      result.teacherId =
        staff._id;

      result.students =
        normalizedStudents;

      // If admin sent result back,
      // teacher editing makes it DRAFT again.
      if (
        result.status === 'SENT_BACK'
      ) {
        result.status = 'DRAFT';
        result.sendBackReason = '';
      }
    }


    // --------------------------------------------------------
    // Class summary
    // --------------------------------------------------------

    const summary =
      calculateClassSummary(
        normalizedStudents
      );


    result.totalStudents =
      summary.totalStudents;

    result.passedStudents =
      summary.passedStudents;

    result.failedStudents =
      summary.failedStudents;

    result.classAveragePercentage =
      summary.classAveragePercentage;

    result.highestPercentage =
      summary.highestPercentage;

    result.lowestPercentage =
      summary.lowestPercentage;


    await result.save();


    return res.status(200).json({

      message:
        'Marks saved successfully',

      resultId:
        result._id,

      status:
        result.status,

      totalStudents:
        result.totalStudents,

      enteredStudents:
        normalizedStudents.filter(
          student =>
            student.subjects.some(
              subject =>
                subject.marksObtained !== null
            )
        ).length,

      canSubmit:
        normalizedStudents.length ===
        rosterStudents.length
    });

  } catch (error) {

    console.error(
      'saveClassResult error:',
      error
    );

    return res.status(500).json({
      message:
        error.message ||
        'Failed to save result'
    });
  }
};


// ============================================================
// 5. SUBMIT RESULT FOR DECLARATION
// ============================================================
//
// POST
// /api/staff/class-results/:id/submit
//
// ============================================================

exports.submitClassResult = async (req, res) => {
  try {

    const {
      id
    } = req.params;


    if (!isValidObjectId(id)) {
      return res.status(400).json({
        message:
          'Invalid result ID'
      });
    }


    const staff =
      await currentStaff(req);


    if (!staff) {
      return res.status(404).json({
        message:
          'Staff profile not found'
      });
    }


    const result =
      await ClassResult.findById(id);


    if (!result) {
      return res.status(404).json({
        message:
          'Result not found'
      });
    }


    // --------------------------------------------------------
    // Teacher ownership
    // --------------------------------------------------------

    if (
      String(result.teacherId) !==
      String(staff._id)
    ) {
      return res.status(403).json({
        message:
          'You are not allowed to submit this result'
      });
    }


    // --------------------------------------------------------
    // Status validation
    // --------------------------------------------------------

    if (
      result.status === 'DECLARED'
    ) {
      return res.status(400).json({
        message:
          'Result is already declared'
      });
    }


    if (
      result.status === 'UNDER_REVIEW'
    ) {
      return res.status(400).json({
        message:
          'Result is already submitted for admin review'
      });
    }


    // --------------------------------------------------------
    // Check every student
    // --------------------------------------------------------

    if (
      !result.students ||
      result.students.length === 0
    ) {
      return res.status(400).json({
        message:
          'No student marks found'
      });
    }


    for (
      const student of result.students
    ) {

      if (
        !student.subjects ||
        student.subjects.length === 0
      ) {
        return res.status(400).json({
          message:
            `Subjects are missing for ${student.studentName}`
        });
      }


      for (
        const subject of student.subjects
      ) {

        if (
          subject.marksObtained === null ||
          subject.marksObtained === undefined
        ) {
          return res.status(400).json({
            message:
              `Marks are missing for ${student.studentName} - ${subject.subjectName}`
          });
        }
      }
    }


    // --------------------------------------------------------
    // Recalculate everything before submission
    // --------------------------------------------------------

    for (
      const student of result.students
    ) {

      const calculated =
        calculateStudentResult(
          student
        );


      student.totalMarks =
        calculated.totalMarks;

      student.totalMaxMarks =
        calculated.totalMaxMarks;

      student.percentage =
        calculated.percentage;

      student.grade =
        calculated.grade;

      student.resultStatus =
        calculated.resultStatus;
    }


    const summary =
      calculateClassSummary(
        result.students
      );


    result.totalStudents =
      summary.totalStudents;

    result.passedStudents =
      summary.passedStudents;

    result.failedStudents =
      summary.failedStudents;

    result.classAveragePercentage =
      summary.classAveragePercentage;

    result.highestPercentage =
      summary.highestPercentage;

    result.lowestPercentage =
      summary.lowestPercentage;


    // --------------------------------------------------------
    // SUBMIT
    // --------------------------------------------------------

    result.status =
      'SUBMITTED';

    result.submittedAt =
      new Date();

    result.submittedBy =
      req.user?.userId || null;

    result.sendBackReason =
      '';


    await result.save();


    return res.json({

      message:
        'Result submitted successfully for admin review',

      resultId:
        result._id,

      status:
        result.status,

      submittedAt:
        result.submittedAt
    });

  } catch (error) {

    console.error(
      'submitClassResult error:',
      error
    );

    return res.status(500).json({
      message:
        error.message ||
        'Failed to submit result'
    });
  }
};


// ============================================================
// EXPORT ALIASES
// ============================================================
//
// Ye aliases future routes ke liye useful hain.
// ============================================================

exports.saveResult =
  exports.saveClassResult;

exports.submitResult =
  exports.submitClassResult;