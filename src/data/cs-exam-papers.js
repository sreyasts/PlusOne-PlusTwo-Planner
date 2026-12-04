const drive = id => `https://drive.google.com/file/d/${id}/view`;
const attachment = id => `https://www.educationobserver.com/forum/attachment.php?aid=${id}`;

export const CS_EXAM_PAPERS = {
  '+1': {
    onam: {
      title: 'August 2019 Onam paper · FFE 30',
      paperUrl: drive('1pznuePwnHN2r9U6ykFx1jKD7L3agxIYO'),
      keyUrl: drive('1vPygIs6ELr1wAjljI-nV3xAoifbjSN3y'),
      legacy: true,
    },
    christmas: {
      title: 'December 2025 Christmas paper · FY 3030',
      paperUrl: attachment(70982),
      malayalamPaperUrl: attachment(70981),
      keyPath: 'pages/cs-christmas-2025-plus-one-key.html',
      legacy: true,
      sharedQuestions: 'Q1–3, 7–10, 12–14, 16, 19–22, 24, 30–31',
    },
    model: {
      title: 'February 2026 Model paper',
      paperUrl: drive('1rBxC0K62d5VBrnZwISgqNw5tzojS879u'),
      keyUrl: drive('1Ia1YcvBEI5cr7KDIX5HPsEYoKDWrOECn'),
      legacy: true,
    },
    public: {
      title: 'March 2026 Public paper · FY-130',
      paperUrl: drive('1GmQk-KOMiHd-eQTtdWMnR0k5Lbgl5V0U'),
      keyUrl: drive('1Njs1JX1p0arpcUhJTgoQ_hAX0TlsS_QC'),
      officialKey: true,
      legacy: true,
    },
  },
  '+2': {
    onam: {
      title: 'August 2026 Onam paper',
      paperUrl: drive('1OL4m6Ef716sUdfhQb8R5SfzaFaXX4Xd5'),
      keyUrl: drive('1ypDybtHO0WYapda1dteN8SFpmwstw4T1'),
    },
    christmas: {
      title: 'December 2025 Christmas paper · SY-4030',
      paperUrl: attachment(71026),
      malayalamPaperUrl: attachment(71025),
      keyPath: 'pages/cs-christmas-2025-plus-two-key.html',
    },
    model: {
      title: 'February 2026 Model paper',
      paperUrl: drive('1O1luqSa6n8tuCOPUvUyzTVCg39yf_i_Y'),
      keyUrl: drive('1Ec8rQjrnWYO2978hWhNFVvdlHPW6hb9w'),
    },
    public: {
      title: 'March 2026 Public paper · SY-230',
      paperUrl: attachment(71240),
      keyUrl: drive('1f-E-dEMCclLD91QzE0DK8_EWrVnXM4V1'),
      officialKey: true,
    },
  },
};
