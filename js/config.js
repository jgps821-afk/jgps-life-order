// ===== 中港國小 生活秩序評分系統：設定檔 =====
// 這個檔案是唯一需要自己修改的地方。改完存檔、上傳到 GitHub 即可。

window.LOS_CONFIG = {
  // 1) Google Apps Script 部署後得到的「網頁應用程式網址」，貼在引號中間。
  //    留空時網頁會進入「示範模式」，分數只存在目前這台裝置，方便先試用。
  API_URL: "https://script.google.com/macros/s/AKfycbwRpvk5_jirgoLEMD0Q_TIvNb2nD1U6kyJtr1SaNcBNZZpHgq1CNlNlOk-83Gms5QXhAw/exec",

  // 2) 學期第 1 週的星期一，以及總週數。
  SEMESTER_START: "2026-08-31",
  WEEKS: 21,

  // 3) 評分者帳號不在這裡設定：帳號存在 Google 試算表的「帳號」工作表，
  //    由管理員在網頁的「帳號管理」新增、停用或重設密碼。

  // 4) 年段名稱與對應的導護崗位（顯示用）。
  GROUPS: {
    low: { name: "低年級", guard: "交通隊指導" },
    mid: { name: "中年級", guard: "東門" },
    high: { name: "高年級", guard: "西門" }
  }
};
