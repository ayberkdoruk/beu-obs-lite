function cleanText(raw) {
  return (raw || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function parseExamsCell(cell) {
  if (!cell) return [];

  // Her <span>, <div> veya <br> ile ayrılmış satır ayrı bir not girişidir.
  const clone = cell.cloneNode(true);
  for (const br of clone.querySelectorAll("br")) br.replaceWith("\n");
  const lines = [];
  const spans = Array.from(clone.querySelectorAll(":scope > span, :scope > div"));
  if (spans.length > 0) {
    for (const span of spans) lines.push(span.textContent);
  } else {
    lines.push(clone.textContent);
  }

  const entries = [];
  for (const line of lines.flatMap((text) => text.split(/\n|\r/))) {
    const text = cleanText(line);
    if (!text) continue;
    // Aynı satırda "Vize: 60 Final: 70" gibi birden çok not olabilir.
    const pairs = Array.from(text.matchAll(/([^:]+?)\s*:\s*(\S+)/g));
    if (pairs.length === 0) {
      entries.push({ label: "Not", score: text });
      continue;
    }
    for (const [, label, score] of pairs) {
      entries.push({ label: cleanText(label), score: cleanText(score) });
    }
  }
  return entries;
}

// "teorik:0 uygulama:0" → "Teorik: 0 | Uygulama: 0". Etiket yoksa metni olduğu gibi bırakır.
function formatLabelPairs(text) {
  const value = cleanText((text || "").replace(/[()]/g, " "));
  const pairs = Array.from(value.matchAll(/([A-Za-zÇĞİÖŞÜçğıöşü][A-Za-zÇĞİÖŞÜçğıöşü ]*?)\s*:\s*([^\s|]+)/g));
  if (pairs.length === 0) return value;
  return pairs
    .map(([, label, val]) => `${cleanText(label).replace(/^./, (c) => c.toLocaleUpperCase("tr-TR"))}: ${val}`)
    .join(" | ");
}

function parseSemesters(doc) {
  const options = Array.from(doc.querySelectorAll("#cmbDonemler option"));
  return options.map((opt) => ({
    value: opt.value,
    label: cleanText(opt.textContent),
    selected: opt.selected || opt.hasAttribute("selected"),
  }));
}

function parseFormState(doc) {
  const fields = {};
  for (const input of doc.querySelectorAll('form input[type="hidden"][name]')) {
    fields[input.name] = input.value || "";
  }
  return fields;
}

function parseBasePage(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  const semesters = parseSemesters(doc);
  const selectedSemester =
    semesters.find((s) => s.selected)?.value || semesters[0]?.value || "";
  const formState = parseFormState(doc);
  return { doc, semesters, selectedSemester, formState };
}

// accept: verilirse yalnızca bu koşula uyan değer kabul edilir, uymayan aday atlanıp aramaya devam edilir.
// separated: değer etiketten ":" ya da ayrı bir öğeyle ayrılmış mı ("Bölüm Ders Programı" menü bağlantısında ayrılmamıştır).
function findLabeledValue(doc, labels, accept = Boolean) {
  const wanted = new Set(labels.map((label) => label.toLocaleLowerCase("tr-TR").replace(/[:：]$/, "")));
  const candidates = Array.from(doc.querySelectorAll("label, th, td, dt, dd, span, strong, b, p, div, li, small"));
  for (const node of candidates) {
    const nodeText = cleanText(node.textContent).toLocaleLowerCase("tr-TR").replace(/[:：]$/, "");
    const inlineLabel = Array.from(wanted).find((label) =>
      nodeText.startsWith(`${label}:`) || nodeText.startsWith(`${label}：`) || nodeText.startsWith(`${label} `)
    );
    if (inlineLabel) {
      const remainder = cleanText(node.textContent).slice(inlineLabel.length).replace(/^\s*[:：-]?\s*/, "");
      if (remainder && !wanted.has(remainder.toLocaleLowerCase("tr-TR")) && accept(remainder, /[:：]/.test(cleanText(node.textContent).charAt(inlineLabel.length)))) return remainder;
    }
    if (!wanted.has(nodeText)) continue;

    const row = node.closest("tr");
    if (row) {
      const cells = Array.from(row.querySelectorAll("th, td"));
      const index = cells.findIndex((cell) => cell === node || cell.contains(node));
      const value = cells.slice(index + 1).map((cell) => cleanText(cell.textContent)).find(Boolean);
      if (value && accept(value, true)) return value;
    }

    const next = node.nextElementSibling;
    const nextText = cleanText(next?.textContent);
    if (nextText && accept(nextText, true)) return nextText;
    if (node.tagName === "LABEL" && node.htmlFor) {
      const control = doc.getElementById(node.htmlFor);
      if (control?.value && accept(cleanText(control.value), true)) return cleanText(control.value);
    }
  }
  return "";
}

function findAgno(doc) {
  const fromLabel = findLabeledValue(doc, [
    "AGNO", "GANO", "AGNO (4'lük)", "GANO (4'lük)",
    "Genel Akademik Not Ortalaması", "Genel Not Ortalaması", "Başarı Not Ortalaması",
  ]);
  if (fromLabel) return fromLabel.match(/[0-4](?:[.,]\d{1,3})?/)?.[0] || fromLabel;

  const pageText = cleanText(doc.body?.textContent);
  const match = pageText.match(/(?:\bAGNO\b|\bGANO\b|Genel Akademik Not Ortalaması|Genel Not Ortalaması|Başarı Not Ortalaması)(?:\s*\([^)]*\))?\s*[:：-]?\s*([0-4](?:[.,]\d{1,3})?)/i);
  return match?.[1] || "";
}

// "Dönem Ortalamaları" gibi başlıklar dönem sanılmasın: değerde yıl aralığı ya da yarıyıl adı aranır.
function isTermName(value) {
  return value.length <= 60 && /\d{4}\s*[-/]\s*\d{4}|(?:^|[^\p{L}])(?:güz|bahar|yaz)(?![\p{L}])/u.test(value.toLocaleLowerCase("tr-TR"));
}

export function parseStudentOverviewHtml(htmlText) {
  const { doc, selectedSemester, semesters } = parseBasePage(htmlText);
  const nameIds = ["lblOgrenciAdSoyad", "lblOgrAdSoyad", "lblOgrAd", "lblAdSoyad", "studentName"];
  let name = "";
  for (const id of nameIds) {
    name = cleanText(doc.getElementById(id)?.textContent);
    if (name) break;
  }
  if (!name) name = findLabeledValue(doc, ["Öğrenci Adı Soyadı", "Ad Soyad", "Adı Soyadı"]);
  if (!name) {
    const greeting = cleanText(doc.body?.textContent).match(/(?:Hoş\s*geldiniz|Hoş\s*geldin|Sayın)\s*[:,]?\s*([^.!|]{3,60})/i);
    if (greeting) name = cleanText(greeting[1]);
  }

  const photo = Array.from(doc.querySelectorAll("img"))
    .map((image) => ({
      image,
      score: (/photo|profil|profile|avatar/i.test(`${image.id} ${image.className}`) ? 2 : 0)
        + (/student|ogrenci|öğrenci|user/i.test(`${image.id} ${image.alt} ${image.className}`) ? 3 : 0),
    }))
    .filter(({ image, score }) => score && image.getAttribute("src")
      && !/logo|captcha/i.test(`${image.id} ${image.alt} ${image.getAttribute("src")}`))
    .sort((a, b) => b.score - a.score)[0]?.image;
  const studentNumberIds = ["lblOgrenciNo", "lblOgrNo", "lblOgrenciNumarasi", "studentNumber"];
  let studentNumber = "";
  for (const id of studentNumberIds) {
    studentNumber = cleanText(doc.getElementById(id)?.textContent);
    if (studentNumber) break;
  }
  if (!studentNumber) studentNumber = findLabeledValue(doc, ["Öğrenci No", "Öğrenci Numarası", "Öğrenci Numarası"]);
  if (!studentNumber) {
    studentNumber = cleanText(doc.body?.textContent).match(/Öğrenci\s*(?:No|Numarası)\s*[:：#-]?\s*(\d{5,12})/i)?.[1] || "";
  }
  const numberBeforeName = name.match(/^\s*(\d{5,12})\s*[-–—|]\s*(.+)$/);
  const numberAfterName = name.match(/^(.+?)\s*[-–—|]\s*(\d{5,12})\s*$/);
  if (numberBeforeName) {
    studentNumber ||= numberBeforeName[1];
    name = cleanText(numberBeforeName[2]);
  } else if (numberAfterName) {
    studentNumber ||= numberAfterName[2];
    name = cleanText(numberAfterName[1]);
  }
  name = cleanText(name).replace(/^(?:Hoş\s*geldiniz?|Sayın)\s*[:,]?\s*/i, "");
  const registrationText = cleanText(doc.getElementById("lblKayitTarih")?.textContent) || findLabeledValue(doc, ["Kayıt Tarihi", "İlk Kayıt Tarihi", "Üniversiteye Kayıt Tarihi"]);
  const registrationDate = registrationText.match(/\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2})\b/)?.[0] || "";
  const selectedOption = semesters.find((semester) => semester.value === selectedSemester);

  return {
    name,
    photoSrc: photo?.getAttribute("src") || "",
    studentNumber,
    agno: cleanText(doc.getElementById("lblAGNO")?.textContent).match(/[0-4](?:[.,]\d{1,3})?/)?.[0] || findAgno(doc),
    faculty: cleanText(doc.getElementById("lblFakAd")?.textContent),
    registrationDate,
    activeTerm: selectedOption?.label || cleanText(doc.getElementById("lblAktifDonem")?.textContent) || findLabeledValue(doc, ["Aktif Dönem", "Dönem"], isTermName),
    learningInfo: cleanText(doc.getElementById("lblProgAd")?.textContent) || findLabeledValue(doc, ["Öğrenim Bilgisi", "Öğrenim Türü", "Program", "Bölüm"], (value, separated) => separated),
  };
}

// Ana sayfadaki "Fakülte/BÖLÜM" etiketinden fakülte kısmını alır (kısaltılmış olabilir).
export function parseStudentFaculty(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  return cleanText(doc.getElementById("lblOgrenciFakulte")?.textContent.split("/")[0]);
}

// Genel Bilgiler sayfasındaki "Kayıt Tarihi / Sınıf" alanından sınıfı alır.
export function parseStudentClassYear(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  const field = doc.getElementById("txtOgrenciSinif");
  const text = cleanText(field?.getAttribute("value") || field?.textContent);
  return text.match(/\/\s*([1-9])\s*$/)?.[1] || "";
}

// BEUN kartında etiket ve değer ayrı span elemanlarıdır.
function parseGradeCard(card) {
  const code = card.querySelector('[id$="_lblDersKod"]');
  if (!code) return null;
  const heading = cleanText(code.parentElement.textContent.split("|")[0]);
  const courseCode = cleanText(code.textContent);
  const rest = heading.slice(courseCode.length).trim();
  const branch = rest.match(/^\(([^)]+)\)/)?.[1] || "";
  const value = suffix => cleanText(card.querySelector('[id$="_lblCard' + suffix + '"]')?.nextElementSibling?.textContent);
  const exams = Array.from(card.querySelectorAll(".ex-i"), row => {
    const [label, score, , classAverage] = Array.from(row.cells, cell => cleanText(cell.textContent));
    return { label, score: score || "--", classAverage };
  }).filter(exam => exam.label);
  return {
    code: courseCode, branch, name: rest.replace(/^(?:\([^)]+\))?\s*[-–—]?\s*/, ""),
    resultStatus: value("Durum"), average: value("Ort"), letterGrade: value("Not") || "--",
    passStatus: "", exams,
  };
}

export function parseGradesHtml(htmlText) {
  const { doc, semesters, selectedSemester, formState } = parseBasePage(htmlText);
  const cards = doc.querySelectorAll(".ex-gc");
  if (cards.length) {
    const courses = Array.from(cards, parseGradeCard).filter(Boolean);
    return { hasData: courses.length > 0, semesters, selectedSemester, formState, courses };
  }
  const table = doc.querySelector("#grd_not_listesi");

  if (!table) {
    return {
      hasData: false,
      semesters,
      selectedSemester,
      formState,
      courses: [],
    };
  }

  const courses = [];
  for (const row of table.querySelectorAll("tr")) {
    if (row.querySelector("th")) continue;
    const cells = row.querySelectorAll("td");
    if (cells.length < 8) continue;

    courses.push({
      branch: cleanText(cells[0].textContent),
      code: cleanText(cells[1].textContent),
      name: cleanText(cells[2].textContent),
      resultStatus: cleanText(cells[3].textContent),
      exams: parseExamsCell(cells[4]),
      average: cleanText(cells[5].textContent),
      letterGrade: cleanText(cells[6].textContent),
      passStatus: cleanText(cells[7].textContent),
      // Satırdaki "İstatistik" düğmesinin postback hedefi; sınıf ortalamaları buradan açılır.
      statsTarget: row.querySelector('a[id*="btnIstatistik"]')?.getAttribute("href")?.match(/__doPostBack\('([^']+)'/)?.[1] || "",
    });
  }

  return {
    hasData: true,
    semesters,
    selectedSemester,
    formState,
    courses,
  };
}

// "İstatistik" düğmesinin yanıtındaki açılır pencere adresi.
export function parseGradeStatsLink(htmlText) {
  return htmlText.match(/prolizPopup[\s\S]{0,200}?['"]([^'"]*start\.aspx[^'"]*)['"]/)?.[1].replace(/&amp;/g, "&") || "";
}

// Not listesi "Vize" / "Final" yazar, istatistik sayfası "Ara Sınav(%40) İlan Edildi:…" / "Yarıyıl Sonu Sınavı(%60)…".
// İkisi de aynı ada indirgenir. "Ara Sınav Mazeret" gibi ayrı sınavlar ayrı kalır.
export function examKey(label) {
  return cleanText((label || "").replace(/\(%[\s\S]*$|İlan Edildi[\s\S]*$/, ""))
    .toLocaleLowerCase("tr-TR")
    .replace(/^ara sınavı?(?=\s*\d*$)/, "vize")
    .replace(/^(?:yarıyıl sonu|dönem sonu|final)(?: sınavı)?(?=\s*\d*$)/, "final")
    .replace(/^bütünleme sınavı$/, "bütünleme")
    .replace(/\s+(?=\d+$)/, "");
}

// Sınav İstatistikleri sayfası: sınav başına ve ders geneli sınıf ortalaması. Yayımlanmamış değer boş kalır.
export function parseGradeStatsHtml(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  const readRows = (id) => Array.from(doc.querySelectorAll(`#${id} tr`), (row) =>
    Array.from(row.querySelectorAll("th, td"), (cell) => cleanText(cell.textContent)));
  const toAverage = (value) => (/^\d+(?:[.,]\d+)?$/.test(value || "") && parseFloat(value.replace(",", ".")) > 0 ? value : "");

  const exams = {};
  let current = "";
  for (const [label = "", value = ""] of readRows("grdIstSnv")) {
    if (/\(%\d|İlan Edildi/.test(label)) {
      current = examKey(label);
    } else if (current && /not ortalaması$/i.test(label) && toAverage(value)) {
      exams[current] ??= value;
    }
  }
  const course = readRows("grdDers").flat();
  const codeIndex = course.indexOf("Ders Kodu");
  return {
    code: codeIndex >= 0 ? course[codeIndex + 1] || "" : "",
    exams,
    overall: toAverage(readRows("grdIst").find(([label]) => label === "Sınıf Ortalaması")?.[1]),
  };
}

export function parseEnrolledCoursesHtml(htmlText) {
  const { doc, semesters, selectedSemester, formState } = parseBasePage(htmlText);
  const container = doc.querySelector("#coursesContainer");

  if (!container) {
    return {
      hasData: false,
      semesters,
      selectedSemester,
      formState,
      summary: { totalCourses: 0, totalCredits: 0, totalAkts: 0, gradedCourses: 0 },
      courses: [],
    };
  }

  const courses = [];
  let totalCredits = 0;
  let totalAkts = 0;
  let gradedCourses = 0;

  for (const card of container.querySelectorAll(".course-card-item")) {
    const details = {};
    for (const item of card.querySelectorAll(".course-details .detail-item")) {
      const label = cleanText(item.querySelector(".detail-label")?.textContent)
        .replace(":", "")
        .toLowerCase();
      const value = cleanText(item.querySelector(".detail-value")?.textContent);
      if (label) details[label] = value;
    }

    const creditNum = parseInt(details["kredi"], 10) || 0;
    const aktsNum = parseInt(details["akts"], 10) || 0;
    const grade = cleanText(card.querySelector(".grade-badge")?.textContent) || "--";

    totalCredits += creditNum;
    totalAkts += aktsNum;
    if (grade && grade !== "--") {
      gradedCourses += 1;
    }

    courses.push({
      code: cleanText(card.querySelector(".course-code")?.textContent),
      name: cleanText(card.querySelector(".course-name")?.textContent),
      branch: details["şube"] || "",
      credit: details["kredi"] || "--",
      akts: details["akts"] || "--",
      tu: details["t+u"] || "--",
      instructor: cleanText(card.querySelector(".instructor-name")?.textContent),
      program: cleanText(card.querySelector(".program-name")?.textContent),
      grade,
    });
  }

  return {
    hasData: true,
    semesters,
    selectedSemester,
    formState,
    summary: {
      totalCourses: courses.length,
      totalCredits,
      totalAkts,
      gradedCourses,
    },
    courses,
  };
}

function parseTable(table) {
  const rows = Array.from(table.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tr"));
  const knownHeaders = [
    "takvim adı", "ders kodu", "sınav adı", "toplam devamsızlık saati", "saat",
    "staj durumu", "başlangıç tarihi", "bitiş tarihi",
  ];
  const headerRow = rows.find((row) => row.querySelector("th")) || rows.find((row) => {
    const firstRowText = cleanText(row.textContent).toLocaleLowerCase("tr-TR");
    return knownHeaders.some((header) => firstRowText.includes(header));
  });
  const headers = headerRow
    ? Array.from(headerRow.querySelectorAll("th, td"), (cell) => cleanText(cell.textContent))
    : [];
  const dataRows = rows
    .filter((row) => row !== headerRow && row.querySelectorAll("td").length)
    .map((row) => Array.from(row.querySelectorAll(":scope > td"), (cell) => cleanText(cell.textContent)))
    .filter((cells) => cells.some(Boolean));
  return { headers, rows: dataRows };
}

function titleCaseTurkish(value) {
  return cleanText(value)
    .toLocaleLowerCase("tr-TR")
    .replace(/(^|[\s'-])([a-zçğıöşü])/gu, (_, boundary, letter) => boundary + letter.toLocaleUpperCase("tr-TR"));
}

function formatInstructor(value) {
  return titleCaseTurkish(cleanText(value).replace(/\s*\.\s*/g, ". "));
}

function parseCourseCode(value) {
  const match = cleanText(value).match(/^(.*?)\s*\(([^)]+)\)$/);
  return match ? { code: match[1].trim(), branch: match[2].trim() } : { code: cleanText(value), branch: "" };
}

function formatRoom(value) {
  const match = cleanText(value).match(/^(.*?)\((.*?)\)(?:\[(.*?)\])?$/);
  if (!match) return cleanText(value);
  const room = cleanText(match[1]);
  const building = titleCaseTurkish(match[2]);
  const parts = [room, building].filter((part, index, all) => part && all.findIndex((item) => item.toLocaleLowerCase("tr-TR") === part.toLocaleLowerCase("tr-TR")) === index);
  return parts.join(", ");
}

function parseTimeRange(value) {
  const match = cleanText(value).match(/^(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})$/);
  return match ? { startTime: match[1], endTime: match[2] } : { startTime: cleanText(value), endTime: "" };
}

function parseWeeklySchedule(table) {
  const headers = Array.from(table.querySelectorAll("thead th, tbody > tr:first-child > th"), (cell) => cleanText(cell.textContent));
  const days = headers.slice(1).map((name) => ({ name, lessons: [] }));
  for (const row of table.querySelectorAll("tbody tr")) {
    const cells = Array.from(row.querySelectorAll(":scope > td"));
    const time = cleanText(cells[0]?.textContent);
    if (!time) continue;
    const timeRange = parseTimeRange(time);
    for (let index = 0; index < days.length; index += 1) {
      const cell = cells[index + 1];
      if (!cell) continue;
      const cards = Array.from(cell.querySelectorAll(".course-info"));
      if (cards.length) {
        for (const card of cards) {
          const parsedCode = parseCourseCode(card.querySelector(".course-code")?.textContent);
          days[index].lessons.push({
            ...timeRange,
            code: parsedCode.code,
            branch: parsedCode.branch,
            name: cleanText(card.querySelector(".course-name")?.textContent),
            room: formatRoom(card.querySelector(".course-room")?.textContent),
            instructor: formatInstructor(card.querySelector(".course-instructor")?.textContent),
          });
        }
      } else {
        const fallback = cleanText(cell.textContent);
        if (fallback) days[index].lessons.push({ ...timeRange, code: "", branch: "", name: fallback, room: "", instructor: "" });
      }
    }
  }
  return days;
}

// Bölüm programı her gün için ayrı tablo verir (grd0 = Pazartesi). Sütunlar:
// Saat, Ders Kodu, Ders Adı, Derslik, Öğretim Elemanı. Çıktı haftalık programla aynı yapıdadır.
function parseDepartmentSchedule(doc) {
  const weekdays = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  const days = weekdays.map((name, index) => {
    const table = doc.getElementById(`grd${index}`);
    const rows = table ? parseTable(table).rows : [];
    const lessons = rows
      .filter((cells) => cells.length >= 5)
      .map(([time, code, name, room, instructor]) => ({
        ...parseTimeRange(time),
        ...parseCourseCode(code),
        name,
        room: formatRoom(room),
        instructor: formatInstructor(instructor),
      }));
    return { name, lessons };
  });
  // Hafta sonu yalnızca ders varsa gösterilir.
  return days.filter((day, index) => index < 5 || day.lessons.length);
}

// Program ve sınıf seçicileri dolu gelmiş ama ders yoksa sayfa geçerlidir, yalnızca boştur (OBS boş gün tablosunu basmayabilir).
// Okunamayan ders satırı varsa sayfa yapısı değişmiş olabilir; o zaman boş sayılmaz.
function isEmptyDepartmentSchedule(doc) {
  if (!doc.querySelector("select#cmbProgram option") || !doc.querySelector("select#cmbSinif option")) return false;
  const tables = Array.from(doc.querySelectorAll('table[id^="grd"]')).filter((table) => /^grd\d$/.test(table.id));
  return tables.every((table) => parseTable(table).rows.every((cells) => cells.length < 2));
}

// Yalnızca üniversitenin kendi alan adındaki https adresleri kabul edilir.
function toSiteUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value, "https://beun.edu.tr/");
    const trusted = url.hostname === "beun.edu.tr" || url.hostname.endsWith(".beun.edu.tr");
    return url.protocol === "https:" && trusted && !url.username && !url.password && !url.port ? url.href : "";
  } catch {
    return "";
  }
}

export function parseSiteHomeHtml(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  function items(section, read) {
    const found = new Map();
    for (const link of doc.querySelectorAll("a[href]")) {
      const url = toSiteUrl(link.getAttribute("href"));
      if (!url.startsWith("https://beun.edu.tr/tr/" + section + "/") || found.has(url)) continue;
      const item = read(link);
      if (item.title) found.set(url, { url, ...item });
    }
    return [...found.values()];
  }
  return {
    news: items("news", link => ({
      title: cleanText(link.querySelector("h3")?.textContent || link.querySelector("img")?.alt),
      image: toSiteUrl(link.querySelector("img")?.getAttribute("src")),
      time: cleanText(link.querySelector("time")?.textContent),
    })),
    announcements: items("announcements", link => {
      const [day, month] = link.querySelectorAll("span");
      return { title: cleanText(link.querySelector("p, h3")?.textContent),
        day: cleanText(day?.textContent), month: cleanText(month?.textContent) };
    }),
  };
}

// Devamsızlık ve staj kayıtları tablo yerine Bootstrap satırlarıyla geliyor.
function parseRepeater(panel) {
  const cells = row => Array.from(row?.children || [], cell => cleanText(cell.textContent));
  const headers = cells(panel.querySelector(".rpt-row-header"));
  const rows = Array.from(panel.querySelectorAll(".rpt-row"), cells).filter(row => row.length > 1);
  return { title: "", headers, rows };
}

function parseExamGroup(group) {
  const title = cleanText(group.querySelector(".exam-course-code")?.textContent);
  const headers = Array.from(group.querySelectorAll("th"), th => cleanText(th.textContent));
  const start = headers[0] ? 0 : 1;
  const rows = Array.from(group.querySelectorAll("tr.exam-group-item"), row =>
    Array.from(row.cells, cell => cleanText(cell.textContent)).slice(start)
  ).filter(row => row.some(Boolean));
  return { title, headers: headers.slice(start), rows };
}

// Ders satırlarını sayar; toplam ve tek hücreli açıklama satırları ders değildir.
// Ders sütunu yoksa tablo yapısı bilinmiyordur ve null döner (0 ders ile karışmaz).
function countCourseRows({ headers, rows }) {
  const column = headers.findIndex((header) => /^ders/.test(header.toLocaleLowerCase("tr-TR")));
  if (column < 0) return null;
  return rows.filter((row) => {
    const filled = row.filter(Boolean);
    if (filled.length < 2 || /^(?:genel )?toplam/.test(filled[0].toLocaleLowerCase("tr-TR"))) return false;
    // Satır genişliği başlıkla uyuşmuyorsa ders sütununun yeri bilinemez.
    return row.length !== headers.length || Boolean(row[column]);
  }).length;
}

export function parsePortalPage(htmlText, kind) {
  const { doc, semesters, selectedSemester, formState } = parseBasePage(htmlText);
  let tables = [];
  let profile = [];
  let scheduleDays = [];
  let courseCount = null;

  if (kind === "advisor") {
    for (const [label, id] of [
      ["Ad Soyad", "lblAdSoyad"], ["Fakülte", "lblFakAd"], ["Bölüm", "lblBolum"],
      ["Program", "lblProgram"], ["Telefon", "lblTel"], ["E-posta", "lblEposta"],
    ]) {
      const value = cleanText(doc.getElementById(id)?.textContent);
      if (value) profile.push({ label, value });
    }
  } else if (kind === "schedule") {
    const table = doc.querySelector(".pivot-grid, .tt-pivot-frame table");
    if (table) scheduleDays = parseWeeklySchedule(table);
  } else if (kind === "departmentSchedule") {
    const pivot = doc.querySelector("#grdPivot");
    scheduleDays = pivot?.querySelector("th") ? parseWeeklySchedule(pivot) : parseDepartmentSchedule(doc);
  } else if (kind === "exams") {
    tables = Array.from(doc.querySelectorAll(".exam-group-container"), parseExamGroup)
      .filter(table => table.rows.length);
  } else if (["attendance", "internship"].includes(kind) && doc.querySelector(".rpt-row-header")) {
    tables = Array.from(doc.querySelectorAll(".rpt-panel"), parseRepeater).filter(table => table.rows.length);
    courseCount = tables.reduce((count, table) => count + table.rows.length, 0);
  } else if (kind === "internship") {
    tables = Array.from(doc.querySelectorAll("table"))
      .map((table) => ({ title: "", ...parseTable(table) }))
      .filter((table) => table.rows.length);
  } else {
    tables = Array.from(doc.querySelectorAll("table[id]"))
      .map((table) => ({ title: "", ...parseTable(table) }));
    // Ders tablosu boş olsa da sayılır; yoksa yandaki açıklama tablosu kayıt sanılır.
    if (kind === "attendance") {
      const counts = tables.map(countCourseRows).filter((count) => count !== null);
      if (counts.length) courseCount = counts.reduce((total, count) => total + count, 0);
    }
    tables = tables.filter((table) => table.rows.length);
  }

  if (kind === "attendance") {
    // "teorik:0 uygulama:0" gibi hücreleri "Teorik: 0 | Uygulama: 0" biçimine çevirir.
    tables = tables.map((table) => ({
      ...table,
      rows: table.rows
        // Sayfa seçici satırı (yalnızca sayfa numarası içeren tek hücre) kayıt değildir.
        .filter((row) => row.length > 1 || /\p{L}/u.test(row[0]))
        .map((row) => row.map(formatLabelPairs)),
    }));
    tables = tables.map((table) => {
      const lastColumn = table.headers.length - 1;
      // Birleştirilmiş hücreli kısa satırlarda son sütun yoktur; onlara bakılmaz ve kırpılmazlar.
      const fullRows = table.rows.filter((row) => row.length === table.headers.length);
      const isEmptyTrailingColumn = lastColumn >= 0 && (
        !table.headers[lastColumn] || (fullRows.length > 0 && fullRows.every((row) => !row[lastColumn]))
      );
      if (!isEmptyTrailingColumn) return table;
      return {
        ...table,
        headers: table.headers.slice(0, -1),
        rows: table.rows.map((row) => (row.length === table.headers.length ? row.slice(0, -1) : row)),
      };
    }).filter((table) => table.rows.length);
  }

  const rowCount = tables.reduce((total, table) => total + table.rows.length, 0);

  const selectOptions = Array.from(doc.querySelectorAll("select"))
    .filter((select) => select.id !== "grdGenel_cmb_PageSelector" && select.id !== "cmbDonemler")
    .map((select) => ({
      name: select.name || select.id,
      label: ({ cmbProgram: "Program", cmbSinif: "Sınıf", cmbSinavTipi: "Sınav Tipi" })[select.id]
        || cleanText(doc.querySelector(`label[for="${CSS.escape(select.id)}"]`)?.textContent)
        || select.id,
      options: Array.from(select.options, (option) => ({
        value: option.value,
        label: cleanText(option.textContent).replace(/^(\d+)\.\s*(?=\S)/, "$1. "),
        selected: option.selected,
      })),
    }));

  return {
    hasData: kind === "internship" || tables.length > 0 || profile.length > 0 || scheduleDays.some((day) => day.lessons.length > 0),
    // Bölüm programı sayfası program seçicisinden tanınır; başka bir seçim kutusu yeterli değildir.
    isDepartmentPage: kind === "departmentSchedule" && Boolean(doc.querySelector("select#cmbProgram")),
    // Geçerli ama derssiz sayfa; içerik bulunamadı uyarısı gösterilmez.
    isEmpty: (kind === "departmentSchedule" && isEmptyDepartmentSchedule(doc))
      || (kind === "schedule" && Boolean(doc.querySelector(".tt-pivot-frame")))
      || (kind === "exams" && Boolean(doc.querySelector("#cmbSinavTipi")))
      || (kind === "attendance" && Boolean(doc.querySelector(".rpt-row-header"))),
    formState,
    semesters,
    selectedSemester,
    tables,
    profile,
    scheduleDays,
    selectOptions,
    count: scheduleDays.reduce((total, day) => total + day.lessons.length, 0) || (courseCount ?? rowCount),
  };
}
