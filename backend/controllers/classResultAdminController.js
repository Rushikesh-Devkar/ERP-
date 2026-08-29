const mongoose = require('mongoose');

const ClassResult = require('../models/ClassResult');
const Staff = require('../models/Staff');
const ClassModel = require('../models/Class');
const Section = require('../models/Section');
const User = require('../models/User');


// ============================================================
// HELPERS
// ============================================================

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}


// ============================================================
// 1. ADMIN RESULT LIST
// ============================================================
//
// GET
// /api/admin/class-results
//
// Query:
//
// ?status=SUBMITTED
// ?academicYear=2025-2026
// ?examName=Final Exam
//
// ============================================================

exports.listResults = async (req, res) => {
  try {

    const {
      status,
      academicYear,
      examName
    } = req.query;


    const filter = {};


    // --------------------------------------------------------
    // Status filter
    // --------------------------------------------------------

    if (status) {

      const allowedStatuses = [
        'DRAFT',
        'SUBMITTED',
        'UNDER_REVIEW',
        'SENT_BACK',
        'DECLARED'
      ];


      if (
        !allowedStatuses.includes(status)
      ) {
        return res.status(400).json({
          message: 'Invalid result status'
        });
      }


      filter.status = status;
    }


    // --------------------------------------------------------
    // Academic year
    // --------------------------------------------------------

    if (academicYear) {
      filter.academicYear =
        String(academicYear).trim();
    }


    // --------------------------------------------------------
    // Exam
    // --------------------------------------------------------

    if (examName) {

      filter.examName =
        String(examName).trim();
    }


    // --------------------------------------------------------
    // Fetch results
    // --------------------------------------------------------

    const results =
      await ClassResult.find(filter)
        .populate(
          'classId',
          'name'
        )
        .populate(
          'sectionId',
          'name'
        )
        .populate(
          'teacherId',
          'fullName employeeId'
        )
        .populate(
          'submittedBy',
          'name email'
        )
        .populate(
          'reviewedBy',
          'name email'
        )
        .populate(
          'declaredBy',
          'name email'
        )
        .sort({
          submittedAt: -1,
          createdAt: -1
        })
        .lean();


    // --------------------------------------------------------
    // Response
    // --------------------------------------------------------

    const formatted =
      results.map(result => ({
        id: result._id,

        academicYear:
          result.academicYear,

        examName:
          result.examName,

        classId:
          result.classId?._id || null,

        className:
          result.classId?.name || '',

        sectionId:
          result.sectionId?._id || null,

        sectionName:
          result.sectionId?.name || '',

        teacherId:
          result.teacherId?._id || null,

        teacherName:
          result.teacherId?.fullName || '',

        studentCount:
          result.totalStudents ||
          result.students?.length ||
          0,

        enteredCount:
          result.students?.filter(
            student =>
              student.subjects?.some(
                subject =>
                  subject.marksObtained !== null &&
                  subject.marksObtained !== undefined
              )
          ).length || 0,

        passedStudents:
          result.passedStudents || 0,

        failedStudents:
          result.failedStudents || 0,

        classAveragePercentage:
          result.classAveragePercentage || 0,

        status:
          result.status,

        submittedAt:
          result.submittedAt,

        reviewedAt:
          result.reviewedAt,

        declaredAt:
          result.declaredAt,

        sendBackReason:
          result.sendBackReason || ''
      }));


    return res.json({
      count: formatted.length,
      results: formatted
    });

  } catch (error) {

    console.error(
      'Admin listResults error:',
      error
    );

    return res.status(500).json({
      message:
        error.message ||
        'Unable to load results'
    });
  }
};


// ============================================================
// 2. GET COMPLETE RESULT
// ============================================================
//
// GET
// /api/admin/class-results/:id
//
// Admin ko complete student-wise result milega.
//
// ============================================================

exports.getResult = async (req, res) => {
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


    const result =
      await ClassResult.findById(id)
        .populate(
          'classId',
          'name'
        )
        .populate(
          'sectionId',
          'name'
        )
        .populate(
          'teacherId',
          'fullName employeeId officialEmail'
        )
        .populate(
          'submittedBy',
          'name email'
        )
        .populate(
          'reviewedBy',
          'name email'
        )
        .populate(
          'declaredBy',
          'name email'
        )
        .lean();


    if (!result) {
      return res.status(404).json({
        message:
          'Result not found'
      });
    }


    return res.json({
      result
    });

  } catch (error) {

    console.error(
      'Admin getResult error:',
      error
    );

    return res.status(500).json({
      message:
        error.message ||
        'Unable to load result'
    });
  }
};


// ============================================================
// 3. START ADMIN REVIEW
// ============================================================
//
// POST
// /api/admin/class-results/:id/review
//
// SUBMITTED → UNDER_REVIEW
//
// ============================================================

exports.startReview = async (req, res) => {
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


    const result =
      await ClassResult.findById(id);


    if (!result) {
      return res.status(404).json({
        message:
          'Result not found'
      });
    }


    // --------------------------------------------------------
    // Only submitted result can enter review
    // --------------------------------------------------------

    if (
      result.status !== 'SUBMITTED'
    ) {
      return res.status(400).json({
        message:
          `Only submitted results can be reviewed. Current status: ${result.status}`
      });
    }


    result.status =
      'UNDER_REVIEW';

    result.reviewedBy =
      req.user.userId;

    result.reviewedAt =
      new Date();


    await result.save();


    return res.json({

      success: true,

      message:
        'Result opened for admin review',

      resultId:
        result._id,

      status:
        result.status,

      reviewedAt:
        result.reviewedAt
    });

  } catch (error) {

    console.error(
      'Admin startReview error:',
      error
    );

    return res.status(500).json({
      message:
        error.message ||
        'Unable to review result'
    });
  }
};


// ============================================================
// 4. SEND RESULT BACK
// ============================================================
//
// POST
// /api/admin/class-results/:id/send-back
//
// Body:
//
// {
//   "reason": "Mathematics marks need correction"
// }
//
// UNDER_REVIEW → SENT_BACK
//
// ============================================================

exports.sendBack = async (req, res) => {
  try {

    const {
      id
    } = req.params;


    const reason =
      String(
        req.body?.reason || ''
      ).trim();


    if (!isValidObjectId(id)) {
      return res.status(400).json({
        message:
          'Invalid result ID'
      });
    }


    if (!reason) {
      return res.status(400).json({
        message:
          'Send back reason is required'
      });
    }


    if (reason.length > 1000) {
      return res.status(400).json({
        message:
          'Send back reason cannot exceed 1000 characters'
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
    // Already declared cannot be sent back
    // --------------------------------------------------------

    if (
      result.status === 'DECLARED'
    ) {
      return res.status(400).json({
        message:
          'Declared result cannot be sent back'
      });
    }


    // --------------------------------------------------------
    // Admin must review first
    // --------------------------------------------------------

    if (
      result.status !== 'UNDER_REVIEW'
    ) {
      return res.status(400).json({
        message:
          'Result must be under admin review before sending it back'
      });
    }


    result.status =
      'SENT_BACK';

    result.sendBackReason =
      reason;

    result.reviewedBy =
      req.user.userId;

    result.reviewedAt =
      new Date();


    await result.save();


    return res.json({

      success: true,

      message:
        'Result sent back to teacher for correction',

      resultId:
        result._id,

      status:
        result.status,

      reason:
        result.sendBackReason
    });

  } catch (error) {

    console.error(
      'Admin sendBack error:',
      error
    );

    return res.status(500).json({
      message:
        error.message ||
        'Unable to send result back'
    });
  }
};


// ============================================================
// 5. DECLARE FINAL RESULT
// ============================================================
//
// POST
// /api/admin/class-results/:id/declare
//
// UNDER_REVIEW → DECLARED
//
// ============================================================

exports.declareResult = async (req, res) => {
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


    const result =
      await ClassResult.findById(id);


    if (!result) {
      return res.status(404).json({
        message:
          'Result not found'
      });
    }


    // --------------------------------------------------------
    // Already declared
    // --------------------------------------------------------

    if (
      result.status === 'DECLARED'
    ) {
      return res.status(400).json({
        message:
          'Result is already declared'
      });
    }


    // --------------------------------------------------------
    // Only under review can be declared
    // --------------------------------------------------------

    if (
      result.status !== 'UNDER_REVIEW'
    ) {
      return res.status(400).json({
        message:
          'Result must be under admin review before declaration'
      });
    }


    // --------------------------------------------------------
    // Final validation
    // --------------------------------------------------------

    if (
      !result.students ||
      result.students.length === 0
    ) {
      return res.status(400).json({
        message:
          'Cannot declare result without students'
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
            `Subjects missing for ${student.studentName}`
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
              `Marks missing for ${student.studentName} - ${subject.subjectName}`
          });
        }
      }
    }


    // --------------------------------------------------------
    // Recalculate final values
    // --------------------------------------------------------

    let totalPercentage = 0;

    let passedStudents = 0;

    let failedStudents = 0;

    let highestPercentage = 0;

    let lowestPercentage = 100;


    for (
      const student of result.students
    ) {

      let totalMarks = 0;

      let totalMaxMarks = 0;


      for (
        const subject of student.subjects
      ) {

        const marks =
          Number(
            subject.marksObtained
          );

        const maxMarks =
          Number(
            subject.maxMarks || 100
          );


        if (
          !Number.isFinite(marks) ||
          marks < 0 ||
          marks > maxMarks
        ) {
          return res.status(400).json({
            message:
              `Invalid marks for ${student.studentName} - ${subject.subjectName}`
          });
        }


        totalMarks += marks;

        totalMaxMarks += maxMarks;
      }


      const percentage =
        totalMaxMarks > 0
          ? Number(
              (
                (totalMarks /
                  totalMaxMarks) *
                100
              ).toFixed(2)
            )
          : 0;


      student.totalMarks =
        totalMarks;

      student.totalMaxMarks =
        totalMaxMarks;

      student.percentage =
        percentage;


      if (percentage >= 90) {
        student.grade = 'A+';
      } else if (percentage >= 80) {
        student.grade = 'A';
      } else if (percentage >= 70) {
        student.grade = 'B+';
      } else if (percentage >= 60) {
        student.grade = 'B';
      } else if (percentage >= 50) {
        student.grade = 'C';
      } else if (percentage >= 35) {
        student.grade = 'D';
      } else {
        student.grade = 'F';
      }


      student.resultStatus =
        percentage >= 35
          ? 'PASS'
          : 'FAIL';


      totalPercentage +=
        percentage;


      if (
        student.resultStatus === 'PASS'
      ) {
        passedStudents++;
      } else {
        failedStudents++;
      }


      highestPercentage =
        Math.max(
          highestPercentage,
          percentage
        );


      lowestPercentage =
        Math.min(
          lowestPercentage,
          percentage
        );
    }


    // --------------------------------------------------------
    // Final class summary
    // --------------------------------------------------------

    result.totalStudents =
      result.students.length;

    result.passedStudents =
      passedStudents;

    result.failedStudents =
      failedStudents;

    result.classAveragePercentage =
      Number(
        (
          totalPercentage /
          result.students.length
        ).toFixed(2)
      );

    result.highestPercentage =
      highestPercentage;

    result.lowestPercentage =
      lowestPercentage;


    // --------------------------------------------------------
    // FINAL DECLARATION
    // --------------------------------------------------------

    result.status =
      'DECLARED';

    result.declaredBy =
      req.user.userId;

    result.declaredAt =
      new Date();

    result.sendBackReason =
      '';


    await result.save();


    return res.json({

      success: true,

      message:
        'Result declared successfully',

      resultId:
        result._id,

      status:
        result.status,

      declaredAt:
        result.declaredAt,

      totalStudents:
        result.totalStudents,

      passedStudents:
        result.passedStudents,

      failedStudents:
        result.failedStudents,

      classAveragePercentage:
        result.classAveragePercentage
    });

  } catch (error) {

    console.error(
      'Admin declareResult error:',
      error
    );

    return res.status(500).json({
      message:
        error.message ||
        'Unable to declare result'
    });
  }
};


// ============================================================
// 6. ADMIN RESULT STATS
// ============================================================
//
// GET
// /api/admin/class-results/stats
//
// ============================================================

exports.getStats = async (req, res) => {
  try {

    const [
      draft,
      submitted,
      underReview,
      sentBack,
      declared
    ] = await Promise.all([

      ClassResult.countDocuments({
        status: 'DRAFT'
      }),

      ClassResult.countDocuments({
        status: 'SUBMITTED'
      }),

      ClassResult.countDocuments({
        status: 'UNDER_REVIEW'
      }),

      ClassResult.countDocuments({
        status: 'SENT_BACK'
      }),

      ClassResult.countDocuments({
        status: 'DECLARED'
      })

    ]);


    return res.json({

      draft,

      submitted,

      underReview,

      sentBack,

      declared,

      pendingReview:
        submitted + underReview,

      total:
        draft +
        submitted +
        underReview +
        sentBack +
        declared
    });

  } catch (error) {

    console.error(
      'Admin getStats error:',
      error
    );

    return res.status(500).json({
      message:
        error.message ||
        'Unable to load result statistics'
    });
  }
};