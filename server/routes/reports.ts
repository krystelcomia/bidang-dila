import { Router } from 'express';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { requireAdmin } from '../auth.js';
import { getDb } from '../db.js';

const router = Router();
router.use(requireAdmin);

interface ReportFilters {
  dateFrom?: string;
  dateTo?: string;
  studentUserId?: string;
  questionId?: string;
  categoryId?: string;
  status?: string;
}

function queryFilteredReportData(filters: ReportFilters) {
  const db = getDb();

  const totalRegisteredStudents = Number(
    (db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'student'").get() as { cnt: number }).cnt
  );
  const totalActiveStudents = Number(
    (
      db
        .prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'student' AND status = 'active'")
        .get() as { cnt: number }
    ).cnt
  );
  const totalQuestionsCreated = Number(
    (db.prepare('SELECT COUNT(*) AS cnt FROM questions').get() as { cnt: number }).cnt
  );

  const allResponses = db
    .prepare(
      `SELECT
         vr.id,
         vr.student_user_id,
         vr.question_id,
         vr.duration_seconds,
         vr.status,
         vr.submitted_at,
         u.full_name AS student_name,
         u.email AS student_email,
         sp.student_id_number,
         q.title AS question_title,
         q.content AS question_content,
         q.difficulty,
         q.category_id,
         qc.name AS category_name,
         t.final_transcript,
         t.word_count,
         e.score,
         e.rating_label,
         e.status AS evaluation_status,
         e.evaluated_at,
         af.feedback_text
       FROM voice_responses vr
       JOIN users u ON u.id = vr.student_user_id
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       JOIN questions q ON q.id = vr.question_id
       JOIN question_categories qc ON qc.id = q.category_id
       LEFT JOIN transcriptions t ON t.response_id = vr.id
       LEFT JOIN evaluations e ON e.response_id = vr.id
       LEFT JOIN admin_feedback af ON af.response_id = vr.id
       ORDER BY vr.submitted_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const responses = allResponses.filter((r) => {
    const day = String(r.submitted_at).slice(0, 10);
    if (filters.dateFrom && day < filters.dateFrom) return false;
    if (filters.dateTo && day > filters.dateTo) return false;
    if (filters.studentUserId && String(r.student_user_id) !== String(filters.studentUserId)) {
      return false;
    }
    if (filters.questionId && String(r.question_id) !== String(filters.questionId)) return false;
    if (filters.categoryId && String(r.category_id) !== String(filters.categoryId)) return false;
    if (filters.status && String(r.status) !== String(filters.status)) return false;
    return true;
  });

  const evaluatedResponses = responses.filter((r) => r.evaluation_status === 'evaluated');
  const unevaluatedResponses = responses.filter((r) => r.evaluation_status !== 'evaluated');
  const participatingStudentIds = new Set(responses.map((r) => Number(r.student_user_id)));
  const scoredList = evaluatedResponses
    .map((r) => (r.score !== null && r.score !== undefined ? Number(r.score) : null))
    .filter((v): v is number => v !== null);
  const averageScore =
    scoredList.length > 0
      ? Number((scoredList.reduce((acc, s) => acc + s, 0) / scoredList.length).toFixed(1))
      : null;

  const studentRows = db
    .prepare(
      `SELECT
         u.id,
         u.full_name,
         u.email,
         u.status,
         sp.student_id_number,
         sp.grade_level,
         sp.section
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.role = 'student'
       ORDER BY u.full_name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const studentSummaries = studentRows
    .filter((s) => !filters.studentUserId || String(s.id) === String(filters.studentUserId))
    .map((s) => {
      const stuResponses = responses.filter((r) => Number(r.student_user_id) === Number(s.id));
      const stuEvaluated = stuResponses.filter((r) => r.evaluation_status === 'evaluated');
      const stuScores = stuEvaluated
        .map((r) => (r.score !== null && r.score !== undefined ? Number(r.score) : null))
        .filter((v): v is number => v !== null);
      const totalSeconds = stuResponses.reduce((acc, r) => acc + Number(r.duration_seconds || 0), 0);
      return {
        id: Number(s.id),
        fullName: String(s.full_name),
        studentIdNumber: String(s.student_id_number ?? ''),
        email: String(s.email),
        status: String(s.status),
        submittedCount: stuResponses.length,
        evaluatedCount: stuEvaluated.length,
        pendingCount: stuResponses.length - stuEvaluated.length,
        totalSpeakingSeconds: Number(totalSeconds.toFixed(1)),
        averageScore:
          stuScores.length > 0
            ? Number((stuScores.reduce((a, b) => a + b, 0) / stuScores.length).toFixed(1))
            : null,
      };
    });

  return {
    summary: {
      totalRegisteredStudents,
      totalActiveStudents,
      participatingStudents: participatingStudentIds.size,
      totalQuestionsCreated,
      filteredResponsesCount: responses.length,
      evaluatedCount: evaluatedResponses.length,
      unevaluatedCount: unevaluatedResponses.length,
      averageScore,
    },
    studentSummaries,
    responses,
  };
}

router.get('/', (req, res) => {
  const filters: ReportFilters = {
    dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
    dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
    studentUserId:
      typeof req.query.studentUserId === 'string' ? req.query.studentUserId : undefined,
    questionId: typeof req.query.questionId === 'string' ? req.query.questionId : undefined,
    categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
  };
  const data = queryFilteredReportData(filters);
  res.json(data);
});

router.get('/export', async (req, res) => {
  const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
  const filters: ReportFilters = {
    dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
    dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
    studentUserId:
      typeof req.query.studentUserId === 'string' ? req.query.studentUserId : undefined,
    questionId: typeof req.query.questionId === 'string' ? req.query.questionId : undefined,
    categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
  };

  const data = queryFilteredReportData(filters);

  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'BIDANG-DILA';
    workbook.created = new Date();

    const summarySheet = workbook.addWorksheet('Buod ng Ulat');
    summarySheet.columns = [
      { header: 'Sukatan (Metric)', key: 'metric', width: 38 },
      { header: 'Halaga (Value)', key: 'value', width: 22 },
    ];
    summarySheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    summarySheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1D4ED8' },
    };
    summarySheet.addRows([
      { metric: 'Kabuuang Rehistradong Mag-aaral', value: data.summary.totalRegisteredStudents },
      { metric: 'Aktibong Mag-aaral', value: data.summary.totalActiveStudents },
      { metric: 'Mga Lumahok na Mag-aaral (Filtered)', value: data.summary.participatingStudents },
      { metric: 'Kabuuang Nalikhang Tanong', value: data.summary.totalQuestionsCreated },
      { metric: 'Kabuuang Naisumiteng Tugon (Filtered)', value: data.summary.filteredResponsesCount },
      { metric: 'Mga Nasuring Tugon', value: data.summary.evaluatedCount },
      { metric: 'Naghihintay ng Pagsusuri', value: data.summary.unevaluatedCount },
      {
        metric: 'Karaniwang Marka (Average Score)',
        value: data.summary.averageScore !== null ? `${data.summary.averageScore}%` : 'Wala pa',
      },
    ]);

    const studentsSheet = workbook.addWorksheet('Pagganap ng Mag-aaral');
    studentsSheet.columns = [
      { header: 'Student ID', key: 'studentIdNumber', width: 16 },
      { header: 'Buong Pangalan', key: 'fullName', width: 28 },
      { header: 'Email', key: 'email', width: 28 },
      { header: 'Katayuan', key: 'status', width: 12 },
      { header: 'Naisumite', key: 'submittedCount', width: 12 },
      { header: 'Nasuri', key: 'evaluatedCount', width: 12 },
      { header: 'Naghihintay', key: 'pendingCount', width: 14 },
      { header: 'Kabuuang Oras (s)', key: 'totalSpeakingSeconds', width: 18 },
      { header: 'Karaniwang Marka', key: 'averageScore', width: 18 },
    ];
    studentsSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    studentsSheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E40AF' },
    };
    for (const s of data.studentSummaries) {
      studentsSheet.addRow({
        ...s,
        averageScore: s.averageScore !== null ? s.averageScore : '—',
      });
    }

    const responsesSheet = workbook.addWorksheet('Mga Tugon at Pagsusuri');
    responsesSheet.columns = [
      { header: 'ID', key: 'id', width: 8 },
      { header: 'Mag-aaral', key: 'student_name', width: 24 },
      { header: 'Student ID', key: 'student_id_number', width: 16 },
      { header: 'Tanong', key: 'question_title', width: 28 },
      { header: 'Kategorya', key: 'category_name', width: 22 },
      { header: 'Petsa ng Pagsusumite', key: 'submitted_at', width: 22 },
      { header: 'Tagal (s)', key: 'duration_seconds', width: 12 },
      { header: 'Katayuan', key: 'status', width: 16 },
      { header: 'Marka', key: 'score', width: 10 },
      { header: 'Antas', key: 'rating_label', width: 20 },
      { header: 'Transkripsyon', key: 'final_transcript', width: 45 },
      { header: 'Puna ng Admin', key: 'feedback_text', width: 35 },
    ];
    responsesSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    responsesSheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1D4ED8' },
    };
    for (const r of data.responses) {
      responsesSheet.addRow({
        id: r.id,
        student_name: r.student_name,
        student_id_number: r.student_id_number,
        question_title: r.question_title,
        category_name: r.category_name,
        submitted_at: r.submitted_at,
        duration_seconds: Number(r.duration_seconds || 0).toFixed(1),
        status: r.status,
        score: r.score ?? '—',
        rating_label: r.rating_label || '—',
        final_transcript: r.final_transcript || '(Walang transkripsyon)',
        feedback_text: r.feedback_text || '',
      });
    }

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="bidang-dila-ulat.xlsx"');
    await workbook.xlsx.write(res);
    res.end();
    return;
  }

  // PDF Export via PDFKit
  const doc = new PDFDocument({ margin: 45, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="bidang-dila-ulat.pdf"');
  doc.pipe(res);

  doc
    .rect(0, 0, doc.page.width, 86)
    .fill('#1D4ED8');
  doc
    .fillColor('#FFFFFF')
    .fontSize(22)
    .font('Helvetica-Bold')
    .text('BIDANG-DILA', 45, 22);
  doc
    .fontSize(10)
    .font('Helvetica')
    .text('Husay sa Pagsasalita, Lakas sa Pagpapahayag — Opisyal na Ulat ng Pagsusuri', 45, 50);
  doc
    .fontSize(9)
    .text(`Petsa ng Paglabas: ${new Date().toLocaleString('en-PH')}`, 45, 65);

  doc.moveDown(2.5);
  doc.fillColor('#0F172A').fontSize(14).font('Helvetica-Bold').text('Buod ng Datos', 45);
  doc.moveDown(0.5);

  const summaryItems = [
    `Kabuuang Rehistradong Mag-aaral: ${data.summary.totalRegisteredStudents}`,
    `Aktibong Mag-aaral: ${data.summary.totalActiveStudents}`,
    `Lumahok na Mag-aaral (saklaw ng filter): ${data.summary.participatingStudents}`,
    `Kabuuang Nalikhang Tanong: ${data.summary.totalQuestionsCreated}`,
    `Kabuuang Naisumiteng Tugon: ${data.summary.filteredResponsesCount}`,
    `Mga Nasuring Tugon: ${data.summary.evaluatedCount}   |   Naghihintay: ${data.summary.unevaluatedCount}`,
    `Karaniwang Marka: ${data.summary.averageScore !== null ? `${data.summary.averageScore} / 100` : 'Wala pa'}`,
  ];

  doc.fontSize(10).font('Helvetica').fillColor('#334155');
  for (const line of summaryItems) {
    doc.text(`• ${line}`, { indent: 10 });
  }

  doc.moveDown(1.2);
  doc.fillColor('#0F172A').fontSize(14).font('Helvetica-Bold').text('Buod ng mga Mag-aaral');
  doc.moveDown(0.4);
  doc.fontSize(9).font('Helvetica');

  if (data.studentSummaries.length === 0) {
    doc.fillColor('#64748B').text('Walang mag-aaral na tumugma sa kasalukuyang filter.');
  } else {
    for (const s of data.studentSummaries.slice(0, 35)) {
      doc
        .fillColor('#1E293B')
        .font('Helvetica-Bold')
        .text(`${s.fullName} (${s.studentIdNumber || 'N/A'})`, { continued: true })
        .font('Helvetica')
        .fillColor('#475569')
        .text(
          ` — Tugon: ${s.submittedCount} | Nasuri: ${s.evaluatedCount} | Karaniwang Marka: ${
            s.averageScore !== null ? s.averageScore : '—'
          }`
        );
    }
  }

  doc.moveDown(1.2);
  doc.fillColor('#0F172A').fontSize(14).font('Helvetica-Bold').text('Mga Naisumiteng Tugon');
  doc.moveDown(0.4);

  if (data.responses.length === 0) {
    doc.fontSize(9).font('Helvetica').fillColor('#64748B').text('Walang naisumiteng tugon sa filter na ito.');
  } else {
    for (const r of data.responses.slice(0, 40)) {
      if (doc.y > 720) doc.addPage();
      doc
        .fillColor('#1D4ED8')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text(`#${r.id} — ${r.student_name} (${r.student_id_number || 'N/A'}) | ${r.question_title}`);
      doc
        .fillColor('#475569')
        .fontSize(8.5)
        .font('Helvetica')
        .text(
          `Kategorya: ${r.category_name} | Katayuan: ${r.status} | Marka: ${
            r.score ?? 'Hindi pa nasusuri'
          } | Tagal: ${Number(r.duration_seconds || 0).toFixed(1)}s | Petsa: ${r.submitted_at}`
        );
      doc
        .fillColor('#0F172A')
        .fontSize(9)
        .text(`Transkripsyon: ${String(r.final_transcript || '(Walang transkripsyon)').slice(0, 320)}`);
      if (r.feedback_text) {
        doc.fillColor('#0369A1').text(`Puna: ${String(r.feedback_text).slice(0, 240)}`);
      }
      doc.moveDown(0.6);
    }
  }

  doc.end();
});

export default router;
