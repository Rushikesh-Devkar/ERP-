const mongoose = require('mongoose');

/*
|--------------------------------------------------------------------------
| Subject Marks
|--------------------------------------------------------------------------
| One student's marks for one subject.
|--------------------------------------------------------------------------
*/

const subjectMarkSchema = new mongoose.Schema(
  {
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
    },

    subjectName: {
      type: String,
      required: true,
      trim: true,
    },

    maxMarks: {
      type: Number,
      required: true,
      min: 1,
      default: 100,
    },

    marksObtained: {
      type: Number,
      min: 0,
      default: null,
    },

    remarks: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { _id: false }
);


/*
|--------------------------------------------------------------------------
| Student Result
|--------------------------------------------------------------------------
| Complete result of one student for one class/exam.
|--------------------------------------------------------------------------
*/

const studentResultSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },

    rollNo: {
      type: String,
      trim: true,
      default: '',
    },

    studentName: {
      type: String,
      trim: true,
      default: '',
    },

    subjects: {
      type: [subjectMarkSchema],
      default: [],
    },

    totalMarks: {
      type: Number,
      default: 0,
      min: 0,
    },

    totalMaxMarks: {
      type: Number,
      default: 0,
      min: 0,
    },

    percentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    grade: {
      type: String,
      default: '',
      trim: true,
    },

    resultStatus: {
      type: String,
      enum: ['PASS', 'FAIL', 'PENDING'],
      default: 'PENDING',
    },
  },
  { _id: false }
);


/*
|--------------------------------------------------------------------------
| Class Result
|--------------------------------------------------------------------------
| One complete result record for:
|
| Academic Year
| + Exam
| + Class
| + Section
|
|--------------------------------------------------------------------------
*/

const classResultSchema = new mongoose.Schema(
  {
    /*
    |--------------------------------------------------------------------------
    | Basic Information
    |--------------------------------------------------------------------------
    */

    academicYear: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },

    examId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Exam',
      default: null,
    },

    examName: {
      type: String,
      required: true,
      trim: true,
    },

    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      required: true,
      index: true,
    },

    sectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Section',
      required: true,
      index: true,
    },


    /*
    |--------------------------------------------------------------------------
    | Subjects included in this result
    |--------------------------------------------------------------------------
    */

    subjectList: {
      type: [
        {
          subjectId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Subject',
            required: true,
          },

          subjectName: {
            type: String,
            required: true,
            trim: true,
          },

          maxMarks: {
            type: Number,
            default: 100,
            min: 1,
          },
        },
        {
          _id: false,
        },
      ],
      default: [],
    },


    /*
    |--------------------------------------------------------------------------
    | Teacher / Class Teacher
    |--------------------------------------------------------------------------
    */

    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Staff',
      required: true,
      index: true,
    },

    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },


    /*
    |--------------------------------------------------------------------------
    | Students
    |--------------------------------------------------------------------------
    */

    students: {
      type: [studentResultSchema],
      default: [],
    },


    /*
    |--------------------------------------------------------------------------
    | Workflow Status
    |--------------------------------------------------------------------------
    |
    | DRAFT
    |   ↓
    | SUBMITTED
    |   ↓
    | UNDER_REVIEW
    |   ↓
    | DECLARED
    |
    | Admin can send it back:
    |
    | UNDER_REVIEW → SENT_BACK
    | SENT_BACK → DRAFT
    |
    |--------------------------------------------------------------------------
    */

    status: {
      type: String,

      enum: [
        'DRAFT',
        'SUBMITTED',
        'UNDER_REVIEW',
        'SENT_BACK',
        'DECLARED',
      ],

      default: 'DRAFT',

      index: true,
    },


    /*
    |--------------------------------------------------------------------------
    | Submission
    |--------------------------------------------------------------------------
    */

    submittedAt: {
      type: Date,
      default: null,
    },


    /*
    |--------------------------------------------------------------------------
    | Admin Review
    |--------------------------------------------------------------------------
    */

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },


    /*
    |--------------------------------------------------------------------------
    | Send Back
    |--------------------------------------------------------------------------
    */

    sendBackReason: {
      type: String,
      trim: true,
      default: '',
    },


    /*
    |--------------------------------------------------------------------------
    | Declaration
    |--------------------------------------------------------------------------
    */

    declaredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },

    declaredAt: {
      type: Date,
      default: null,
    },


    /*
    |--------------------------------------------------------------------------
    | Class Summary
    |--------------------------------------------------------------------------
    */

    classAveragePercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    totalStudents: {
      type: Number,
      default: 0,
      min: 0,
    },

    passedStudents: {
      type: Number,
      default: 0,
      min: 0,
    },

    failedStudents: {
      type: Number,
      default: 0,
      min: 0,
    },

    highestPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    lowestPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
  },

  {
    timestamps: true,
  }
);


/*
|--------------------------------------------------------------------------
| Unique Result
|--------------------------------------------------------------------------
| Same class + section + exam + academic year
| cannot have duplicate result records.
|--------------------------------------------------------------------------
*/

classResultSchema.index(
  {
    academicYear: 1,
    examName: 1,
    classId: 1,
    sectionId: 1,
  },
  {
    unique: true,
  }
);


/*
|--------------------------------------------------------------------------
| Helpful Indexes
|--------------------------------------------------------------------------
*/

classResultSchema.index({
  teacherId: 1,
  status: 1,
});

classResultSchema.index({
  classId: 1,
  sectionId: 1,
  status: 1,
});


module.exports = mongoose.model(
  'ClassResult',
  classResultSchema
);