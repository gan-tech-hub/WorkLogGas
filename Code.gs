// ==============================
// 🔧 設定
// ==============================
// スクリプトプロパティを全聚徳
const PROPS = PropertiesService.getScriptProperties();
const SUPABASE_URL = PROPS.getProperty("SUPABASE_URL");
const API_KEY = PROPS.getProperty("API_KEY");
const OPENAI_API_KEY = PROPS.getProperty("OPENAI_API_KEY");
const SPREADSHEET_ID = PROPS.getProperty("SPREADSHEET_ID");
const EMAIL_ADDRESS = PROPS.getProperty("EMAIL_ADDRESS");


// ==============================
// 📥 データ取得
// ==============================
function fetchWorkLogs() {
  const today = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");
  const url = `${SUPABASE_URL}/rest/v1/reports?select=*&date=eq.${today}&order=date.asc`;

  const options = {
    method: "get",
    headers: {
      "apikey": API_KEY,
      "Authorization": `Bearer ${API_KEY}`,
      "Content-Type": "application/json"
    }
  };

  const response = UrlFetchApp.fetch(url, options);
  console.log(`対象日: ${today}`);
  return JSON.parse(response.getContentText());
}


// ==============================
// 🧹 クレンジング（Refiner）
// ==============================
function refineWorkLogs(logs) {
  return logs.map(log => {
    let task = log.task;

    if (task.includes("MTG")) task = "ミーティング";
    else if (task.includes("API")) task = "API開発";
    else if (task.includes("仕様")) task = "仕様レビュー";

    return {
      ...log,
      refined_content: task
    };
  });
}


// ==============================
// 🚀 実行関数（エントリーポイント）
// ==============================
function runRefiner() {
  // データ取得
  console.log("=== ログデータ取得 ===");
  const logs = fetchWorkLogs();

  // 条件変換
//  console.log("=== データクレンジング(条件) ===");
//  const refinedLogs = refineWorkLogs(logs);

  // AI変換
  console.log("=== データクレンジング(AI) ===");
  const refinedLogs = refineWithAI(logs);

  // スプシ出力
  console.log("=== スプレッドシート出力 ===");
  outputToSpreadsheet(refinedLogs);

  // 日報生成
  console.log("=== 日報生成 ===");
  const report = generateReport(refinedLogs);

  // スプシ日報出力
  console.log("=== 日報をスプレッドシート出力 ===");
  outputReportToSpreadsheet(report);

  // メール送信
  console.log("=== 日報をメール送信 ===");
  sendReportByEmail(report);
}


// ==============================
// 📊 スプレッドシート出力
// ==============================
function outputToSpreadsheet(refinedLogs) {
  const sheetName = "WorkLog";

  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = spreadsheet.getSheetByName(sheetName);

  // シートが無ければ作成
  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
  }

  // 初期化
  sheet.clear();

  // ヘッダー
  const headers = ["日付", "作業内容", "クレンジング後", "時間（h）"];
  sheet.appendRow(headers);

  // データを配列化
  const rows = refinedLogs.map(log => [
    log.date,
    log.task,
    log.refined_content,
    log.hours
  ]);

  // 一括書き込み
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
}


// ==============================
// 🤖 AIクレンジング
// ==============================
function refineWithAI(logs) {
  if (!logs || logs.length === 0) return [];

  // 入力データ整形（改行区切り）
  const contents = logs.map(log => log.task).join("\n");

  const prompt = `
以下の作業内容を、それぞれ1行ずつ業務ログ用の簡潔なラベルに変換してください。
名詞のみ・10文字以内・表記ゆれ統一。

入力:
${contents}

出力は同じ順番で1行ずつ。
余計な説明は不要。
`;

  const response = UrlFetchApp.fetch("https://api.openai.com/v1/chat/completions", {
    method: "post",
    headers: {
      "Authorization": `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    payload: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: "あなたは業務ログを整形するアシスタントです。" },
        { role: "user", content: prompt }
      ],
      temperature: 0.2
    })
  });

  const result = JSON.parse(response.getContentText());
  const text = result.choices[0].message.content.trim();

  // 行ごとに分割
  const outputs = text
    .split("\n")
    .filter(line => line.trim() !== "")
    .map(line => line.trim());

  // logsにマージ
  return logs.map((log, index) => ({
    ...log,
    refined_content: outputs[index] || log.task
  }));
}


// ==============================
// 📝 日報テキスト生成＋カテゴリ分析
// ==============================
function generateReport(logs) {
  if (!logs || logs.length === 0) return "本日の業務はありません。";

  let total = 0;

  const lines = logs.map(log => {
    total += Number(log.hours || 0);
    return `・${log.refined_content}（${log.hours}時間）`;
  });

  // カテゴリ分析
  const categorySummary = analyzeCategories(logs);

  const categoryLines = Object.entries(categorySummary)
    .map(([key, value]) => `・${key}：${value}時間`);

  const report = `
本日の業務

【日ごと】
${lines.join("\n")}

合計：${total}時間

【カテゴリ別】
${categoryLines.join("\n")}
`;

  return report.trim();
}


// ==============================
// 📊 日報をスプレッドシートに保存
// ==============================
function outputReportToSpreadsheet(report) {
  const sheetName = "日報";

  const spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = spreadsheet.getSheetByName(sheetName);

  // シートがなければ作成
  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
    sheet.appendRow(["日付", "日報"]);
  }

  const today = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");

  // 書き込み
  const row = [[today, report]];
  const startRow = sheet.getLastRow() + 1;

  sheet.getRange(startRow, 1, 1, 2).setValues(row);

  sheet.getRange(startRow, 2).setWrap(true);
}


// ==============================
// 📩 日報をメール送信
// ==============================
function sendReportByEmail(report) {
  const today = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd");

  MailApp.sendEmail({
    to: EMAIL_ADDRESS,
    subject: `【日報】${today}`,
    body: report
  });
}


// ==============================
// 📊 カテゴリ別集計
// ==============================
function analyzeCategories(logs) {
  const summary = {};

  logs.forEach(log => {
    const key = log.refined_content;

    if (!summary[key]) {
      summary[key] = 0;
    }

    summary[key] += Number(log.hours || 0);
  });

  return summary;
}
