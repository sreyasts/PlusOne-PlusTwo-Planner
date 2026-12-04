const drive = id => `https://drive.google.com/file/d/${id}/view`;
const attachment = id => `https://www.educationobserver.com/forum/attachment.php?aid=${id}`;

const computerSciencePapers = {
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

const paper = (title, paperId, keyId, officialKey = false) => ({
  title, paperUrl: drive(paperId), keyUrl: drive(keyId), officialKey,
});

const onam2019 = 'August 2019 Onam paper';
const onam2026 = 'August 2026 Onam paper';
const christmas2025 = 'December 2025 Christmas paper';
const model2026 = 'February 2026 Model paper';
const public2026 = 'March 2026 Public paper';

// Original administered papers. HSSLiVE indexes Onam, Christmas and March; HSS Reporter indexes the February model exam.
const papers = {
  '+1': {
    onam: {
      Physics: paper(onam2019, '13bxnFuUHY7Y-FNHSGkh1EAksemz1bsMP', '1qwruEtLPArRc9fw62CzpWHpWuslwS1Yz'),
      Mathematics: paper(onam2019, '1w7Mgev0Hk7-kvP0oHITnotLNtwINn_AN', '1UOdhdH0azmGAxxzazgLTpo9gLTAXQHiS'),
      Chemistry: paper(onam2019, '1XpUFYOEE1Xl1p0oi2BYigSz7fKtjhmJu', '1qtTtWU-hor5zDLc_qaaO4LZ8e95FCbjE'),
    },
    christmas: {
      Physics: paper(christmas2025, '1KpAnSPVlr1ZoL-RpaRYyXr3cuH4sqQGm', '1Wv3WmN4GqUeF4e8-6_NzW0AEEDUtThhC'),
      Mathematics: paper(christmas2025, '1WzW3MdyW5scY1o4FErtoNkILm12a_iV9', '1ue8ntQXwI2oBdybTpCiVoFH9QYWIQOln'),
      Chemistry: paper(christmas2025, '1GpZeBZanpUJ52Qo7pmKUpbLV-82EULVx', '1YSZWeP_f6JyGR4RfqEIpl0iyowwTa19y'),
    },
    model: {
      Physics: paper(model2026, '1EaFhj3He1YRotGzlISaJo_hX7w_AqFTj', '1SbEnV45z0qjScOw1b4zpfs8QbJp8CkL5'),
      Mathematics: paper(model2026, '1BAjI3DtaovYhMFAN6i7Pa1r13CqXyB9p', '1U0abY110ay8cx0gFEidb0-2Cdd-Xmi6Y'),
      Chemistry: paper(model2026, '1uTGlRQHL1tXp5mwemHm1UPiMx002Z6ah', '1wupj6wDNJsq9uieuq5TVPB-72rBU-sE-'),
    },
    public: {
      Physics: paper(public2026, '1QGjYrhm60Wl8pBZnC25uD4u0yRIu97PE', '1CinhoRhcQMYiEuNDZsq98CRQb7jb-5hT', true),
      Mathematics: paper(public2026, '17b4Lo4YA29L5N56j1y6KfdDvez-1u0Kc', '1ymGhXXOJLJOY8lSBkeRtSE1yru-2XsO9', true),
      Chemistry: paper(public2026, '1R1T5hr-R0mIaoTomV4AV2Xp_AJw5FkvS', '1ODSFC1WpWmSlbJeBGZ079J-zOOnfB6QO', true),
    },
  },
  '+2': {
    onam: {
      Physics: paper(onam2026, '18NQ-NbMuC01lBjZQQJRKfD0RHOgYpGVe', '1Bpq97gmCV5az1MSZ02yXs1vyit0pOQPj'),
      Mathematics: paper(onam2026, '1AArAMublFrBXm5VgRkJVlZT7sxIKVfw3', '1uDjlalhaz-1OhGQtB_Dc-gFLB67-YJkZ'),
      Chemistry: paper(onam2026, '1Z0GVeVVetxdhCbQl7csSHcd2HEq_2afS', '1YC3inz4vP9-YCt1AaBVVukBOhAf8ertH'),
    },
    christmas: {
      Physics: paper(christmas2025, '1zOWjNwAyeX89-fd9z1YK4wDUYQxyaWdG', '1InnRKE3Ns5it6dqXN-L1SLJBa-NaJxKy'),
      Mathematics: paper(christmas2025, '1xbn-p5t1E6fg02HQ2cp0Z0nDgHevY8Cg', '1uCue1kdE1gelb_40FnGkzdQCwLylTfMS'),
      Chemistry: paper(christmas2025, '1NuX6GG00IFgb1Mq7RYtCCKeHgwiHcr7f', '1dLQbDC8nIfK75lTaL9ygy4XKeIngz5Pv'),
    },
    model: {
      Physics: paper(model2026, '1Q3BiNAnZOIhK0UkuP0A7udQs_Rvp26I8', '1hJCm4n1wyxjo50gf15JbMNjFG2B5j6fL'),
      Mathematics: paper(model2026, '15ALhd_SEx7vMhK5IJZ2QnOmIe3RnODhN', '1dahK8D3QRWC8RXNyv8BbS3ybVJ0bNXCY'),
      Chemistry: paper(model2026, '1-gcOqh2Z4Nd_uI0NNGJBerUIWpHemor0', '1x3WY8NVf0uehbSN1I0D3VU_mJ6zBLwBV'),
    },
    public: {
      Physics: paper(public2026, '1W5pUWY0VM2InTiPlhYdC-wHPPon2twWm', '1oZzQyxaKFZEi7-AiOJfgqLk0A526f9bA', true),
      Mathematics: paper(public2026, '1x3Al5rQ8P8ACvble7ZaM9GEU-A9rxNJY', '1xtkY7y4F33aPmch6NFcMp7NLpEUexkir', true),
      Chemistry: paper(public2026, '1fQfHwB9lwIobg5aIRH1dbPJT3AGBhAQi', '1FUTVJiY87GYYn0SkeLdxiTfamwFQFVhz', true),
    },
  },
};

export function getSciencePapers(grade, cycle) {
  const subjectPapers = papers[grade]?.[cycle];
  return subjectPapers ? { ...subjectPapers, 'Computer Science': computerSciencePapers[grade][cycle] } : {};
}
