/** 本机 Web 单页 HTML（内联 CSS/JS，无外部依赖） */
export function renderPage(csrfToken = ''): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="csrf-token" content="${csrfToken}">
<title>mdpub · 本机发布台</title>
<style>
:root{
  color-scheme:light;
  --bg:#f6f7fb;--bg-glow:radial-gradient(1000px 520px at 12% -12%,#e9ebff 0%,transparent 62%);
  --surface:#fff;--surface-2:#f8f9fc;--surface-3:#eef1f6;
  --border:#e5e8ef;--border-strong:#d6dae4;
  --text:#151926;--text-2:#5a6474;--text-3:#8b95a7;
  --brand:#5145e8;--brand-2:#6d5df6;--brand-soft:#f0efff;--brand-border:#d7d3ff;
  --success:#087a4b;--success-soft:#eafaf1;--success-border:#b7e9cd;
  --warn:#a85c00;--warn-soft:#fff7e8;--warn-border:#f5d99b;
  --danger:#c8352b;--danger-soft:#fff0ef;--danger-border:#f6c5c1;
  --info:#2563eb;--info-soft:#eff6ff;--info-border:#c7dcff;
  --shadow-sm:0 1px 2px rgba(18,24,40,.04),0 1px 3px rgba(18,24,40,.05);
  --shadow-lg:0 24px 64px rgba(18,24,40,.22);
  --r-sm:8px;--r-md:12px;--r-lg:16px;--r-xl:20px;
  --mono:ui-monospace,SFMono-Regular,"JetBrains Mono",Menlo,Consolas,monospace;
  --sans:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;
}
@media (prefers-color-scheme:dark){:root{
  color-scheme:dark;
  --bg:#0f1218;--bg-glow:radial-gradient(900px 480px at 12% -12%,#252149 0%,transparent 62%);
  --surface:#171b24;--surface-2:#1d222d;--surface-3:#262c39;
  --border:#2b3240;--border-strong:#3a4354;
  --text:#eef1f7;--text-2:#b2bbca;--text-3:#818c9f;
  --brand:#8b7dff;--brand-2:#a293ff;--brand-soft:#262248;--brand-border:#453d7a;
  --success:#5ad39a;--success-soft:#123326;--success-border:#2c6b4d;
  --warn:#f2b85c;--warn-soft:#3a2a12;--warn-border:#6b5226;
  --danger:#ff8a80;--danger-soft:#3b1c1c;--danger-border:#7a3636;
  --info:#7fb0ff;--info-soft:#162742;--info-border:#2f4f7d;
  --shadow-sm:0 1px 2px rgba(0,0,0,.3);--shadow-lg:0 24px 64px rgba(0,0,0,.55);
}}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;min-height:100vh;background:var(--bg);background-image:var(--bg-glow);background-attachment:fixed;color:var(--text);font:14px/1.6 var(--sans);-webkit-font-smoothing:antialiased}
button,input,textarea{font:inherit}
button{cursor:pointer}
a{color:var(--brand)}
.num{font-variant-numeric:tabular-nums}
.icon{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.svg-sprite{position:absolute;width:0;height:0;overflow:hidden}
.skip-link{position:absolute;left:-9999px;top:8px;z-index:100;background:var(--brand);color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none}
.skip-link:focus{left:12px}
::focus-visible{outline:2px solid var(--brand);outline-offset:2px}

.topbar{height:62px;display:flex;align-items:center;gap:12px;padding:0 24px;background:var(--surface);border-bottom:1px solid var(--border);position:sticky;top:0;z-index:40}
.logo{width:32px;height:32px;border-radius:10px;background:linear-gradient(135deg,var(--brand),var(--brand-2));color:#fff;display:grid;place-items:center;font:700 12px var(--mono);box-shadow:0 4px 12px rgba(81,69,232,.28)}
.brand{font:650 15px var(--mono);letter-spacing:-.2px}
.sub{font-size:12px;color:var(--text-3);border-left:1px solid var(--border);padding-left:12px}
.top-actions{margin-left:auto;display:flex;align-items:center;gap:8px}
.local{display:inline-flex;align-items:center;gap:7px;padding:6px 11px;border-radius:999px;background:var(--success-soft);border:1px solid var(--success-border);color:var(--success);font-size:11px;font-weight:650}
.local .icon{width:14px;height:14px}
.activity{display:none;align-items:center;gap:7px;padding:6px 11px;border-radius:999px;background:var(--info-soft);border:1px solid var(--info-border);color:var(--info);font-size:11px;font-weight:650}
.activity.show{display:inline-flex}
.activity .spinner{width:12px;height:12px;border:2px solid var(--info-border);border-top-color:var(--info);border-radius:50%;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.icon-btn{display:inline-grid;place-items:center;width:32px;height:32px;border:1px solid var(--border);background:var(--surface-2);color:var(--text-2);border-radius:9px;padding:0}
.icon-btn:hover{color:var(--brand);border-color:var(--brand-border)}
.btn-menu{display:none}

.layout{display:grid;grid-template-columns:272px minmax(0,1fr);gap:18px;max-width:1560px;margin:22px auto;padding:0 24px;align-items:start}
.side-backdrop{display:none}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);box-shadow:var(--shadow-sm)}
.side{padding:18px;position:sticky;top:84px;max-height:calc(100vh - 106px);overflow:auto}
.side-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px}
.side-title{font-size:12px;font-weight:750;letter-spacing:.08em;text-transform:uppercase;color:var(--text-3)}
.side-close{display:none}
.side-sub{font-size:11px;color:var(--text-3);margin-bottom:14px}
.section-label{display:flex;align-items:center;gap:7px;margin:18px 0 9px;font-size:11px;font-weight:750;letter-spacing:.06em;text-transform:uppercase;color:var(--text-3)}
.section-label .icon{width:14px;height:14px}
.section-label .count{margin-left:auto;font:10px var(--mono);color:var(--text-3)}
.search-box{position:relative;margin-bottom:8px}
.search-box .icon{position:absolute;left:9px;top:50%;transform:translateY(-50%);width:13px;height:13px;color:var(--text-3);pointer-events:none}
.search-box input{width:100%;border:1px solid var(--border);border-radius:8px;padding:6px 9px 6px 28px;font-size:12px;background:var(--surface-2);color:var(--text)}
.search-box input:focus{border-color:var(--brand);outline:none;box-shadow:0 0 0 3px var(--brand-soft)}
.search-box kbd{position:absolute;right:7px;top:50%;transform:translateY(-50%);font:10px var(--mono);color:var(--text-3);border:1px solid var(--border);border-radius:4px;padding:0 4px;background:var(--surface)}
.empty{padding:10px 2px;font-size:11.5px;color:var(--text-3)}
.empty-icon{display:flex;flex-direction:column;align-items:center;gap:8px;padding:22px 10px;color:var(--text-3);font-size:12px;text-align:center}
.empty-icon .icon{width:26px;height:26px;stroke-width:1.4;opacity:.7}
.skel{border-radius:8px;background:linear-gradient(90deg,var(--surface-2) 25%,var(--surface-3) 45%,var(--surface-2) 65%);background-size:200% 100%;animation:shimmer 1.3s infinite}
@keyframes shimmer{to{background-position:-200% 0}}
.skel-item{height:38px;margin-bottom:5px}
.article-item{position:relative;display:block;width:100%;text-align:left;border:1px solid transparent;background:transparent;border-radius:10px;padding:9px 10px 9px 12px;margin-bottom:4px;color:var(--text-2);font-size:12.5px;transition:background .15s,border-color .15s,color .15s}
.article-item:hover{background:var(--surface-2);color:var(--text)}
.article-item.active{background:var(--brand-soft);border-color:var(--brand-border);color:var(--brand);font-weight:650}
.article-item.active:before{content:"";position:absolute;left:0;top:8px;bottom:8px;width:3px;border-radius:3px;background:var(--brand)}
.article-item .a-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.article-item small{display:flex;align-items:center;gap:6px;color:var(--text-3);font:10px var(--mono);margin-top:2px}
.pub-dots{display:inline-flex;align-items:center;gap:3px;margin-left:auto}
.pub-dot{width:6px;height:6px;border-radius:50%;background:var(--success)}
.pub-dot.manual{background:var(--warn)}
.plat-line{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 2px;font-size:12px}
.plat-name{display:inline-flex;align-items:center;gap:8px;color:var(--text-2)}
.plat-dot,.dot{width:8px;height:8px;border-radius:50%;background:var(--text-3);display:inline-block;flex:none}
.plat-line.connected .plat-dot{background:var(--success);box-shadow:0 0 0 3px var(--success-soft)}
.plat-line.busy .plat-dot{background:var(--brand);animation:pulse 1.2s infinite}
.plat-state{font-size:10.5px;color:var(--text-3)}
.muted{color:var(--text-3);font-size:10px}
.run-item{display:block;width:100%;text-align:left;border:1px solid var(--border);background:var(--surface-2);border-radius:8px;padding:7px 9px;margin-bottom:5px;cursor:pointer;font:11px var(--mono);color:var(--text-2);transition:border-color .15s,color .15s}
.run-item:hover{border-color:var(--brand);color:var(--brand)}
.run-item .run-line{display:flex;align-items:center;gap:6px}
.run-item .run-dots{margin-left:auto;display:inline-flex;gap:3px}
.run-item .rdot{width:6px;height:6px;border-radius:50%;background:var(--text-3)}
.run-item .rdot.published{background:var(--success)}
.run-item .rdot.awaiting_confirm,.run-item .rdot.drafted{background:var(--info)}
.run-item .rdot.manual-required{background:var(--warn)}
.run-item .rdot.failed{background:var(--danger)}
.run-item .rdot.dryrun,.run-item .rdot.skipped{background:var(--text-3);opacity:.5}
.run-item small{color:var(--text-3)}
.cred-box{border-top:1px solid var(--border);margin-top:16px;padding-top:14px}
.cred-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;padding:5px 2px}
.cred-row .ok{color:var(--success)}
.cred-row .off{color:var(--text-3)}
.cred-row .busy{color:var(--brand)}
.link-btn{border:0;background:none;color:var(--brand);padding:0;font-size:11px;cursor:pointer;text-decoration:none;font-family:inherit}
.link-btn:hover{text-decoration:underline}
.cred-form{margin-top:9px;display:none;flex-direction:column;gap:8px;border:1px solid var(--border);border-radius:10px;padding:12px;background:var(--surface-2)}
.cred-form.open{display:flex}
.cred-form label{font-size:11px;color:var(--text-2);display:block;margin-bottom:3px;font-weight:600}
.cred-form input,.cred-form textarea{width:100%;border:1px solid var(--border-strong);border-radius:7px;padding:7px 9px;font:12px var(--mono);background:var(--surface);color:var(--text)}
.cred-form textarea{min-height:80px;resize:vertical}
.cred-form .hint{font-size:10.5px;color:var(--text-3);line-height:1.55}
.cred-form .actions{display:flex;gap:8px;margin-top:2px}

.main{padding:22px;min-height:640px}
.doc-head{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:16px}
.doc-head h1{margin:0;font-size:20px;font-weight:700;letter-spacing:-.02em;line-height:1.3}
.badge{display:inline-flex;align-items:center;gap:5px;font:10.5px var(--mono);padding:4px 8px;border-radius:7px;background:var(--surface-3);border:1px solid var(--border);color:var(--text-2);white-space:nowrap}
.badge.accent{background:var(--brand-soft);border-color:var(--brand-border);color:var(--brand)}
.dirty{display:none;align-items:center;gap:5px;font:10.5px var(--mono);padding:4px 8px;border-radius:7px;background:var(--warn-soft);border:1px solid var(--warn-border);color:var(--warn)}
.dirty.show{display:inline-flex}
.stepper{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:0 0 18px;padding:12px;background:var(--surface-2);border:1px solid var(--border);border-radius:var(--r-md)}
.step{position:relative;display:flex;align-items:center;gap:8px;padding:5px 6px;border-radius:8px;color:var(--text-3);font-size:11.5px;min-width:0}
.step:not(:last-child):after{content:"";position:absolute;right:-6px;top:50%;width:8px;height:1px;background:var(--border-strong)}
.step-num{width:21px;height:21px;flex:none;border-radius:50%;display:grid;place-items:center;border:1px solid var(--border-strong);background:var(--surface);font:600 10px var(--mono)}
.step-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.step.active{color:var(--brand);font-weight:650}
.step.active .step-num{border-color:var(--brand);background:var(--brand);color:#fff}
.step.done{color:var(--success)}
.step.done .step-num{border-color:var(--success);background:var(--success-soft);color:var(--success)}

.toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:1px solid var(--border-strong);background:var(--surface);color:var(--text-2);border-radius:9px;padding:8px 12px;font-size:12.5px;font-weight:600;transition:background .15s,border-color .15s,color .15s,transform .1s;position:relative}
.btn:hover:not(:disabled){border-color:var(--brand);color:var(--brand);background:var(--brand-soft)}
.btn:active:not(:disabled){transform:translateY(1px)}
.btn.primary{background:var(--brand);border-color:var(--brand);color:#fff;box-shadow:0 4px 12px rgba(81,69,232,.22)}
.btn.primary:hover:not(:disabled){background:var(--brand-2);border-color:var(--brand-2);color:#fff}
.btn.danger{border-color:var(--danger-border);background:var(--danger-soft);color:var(--danger)}
.btn.danger:hover:not(:disabled){background:var(--danger);border-color:var(--danger);color:#fff}
.btn.sm{padding:4px 9px;font-size:11px;border-radius:7px}
.btn:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}
.btn[aria-busy="true"] .btn-label{opacity:.75}
.live-toggle{margin-left:auto;display:inline-flex;align-items:center;gap:8px;padding:6px 10px;border:1px solid var(--border);border-radius:9px;background:var(--surface-2);font-size:11.5px;color:var(--text-2);cursor:pointer;user-select:none}
.live-toggle input{position:absolute;opacity:0;width:0;height:0}
.switch{width:30px;height:17px;border-radius:999px;background:var(--border-strong);position:relative;transition:background .15s}
.switch:after{content:"";position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:#fff;transition:transform .15s;box-shadow:0 1px 2px rgba(0,0,0,.22)}
.live-toggle input:checked + .switch{background:var(--danger)}
.live-toggle input:checked + .switch:after{transform:translateX(13px)}
.live-toggle.on{border-color:var(--danger-border);background:var(--danger-soft);color:var(--danger)}

.editor-shell{border:1px solid var(--border-strong);border-radius:var(--r-md);overflow:hidden;background:var(--surface-2);transition:border-color .15s,box-shadow .15s}
.editor-shell:focus-within{border-color:var(--brand);box-shadow:0 0 0 3px var(--brand-soft)}
.editor-bar{display:flex;align-items:center;gap:8px;padding:8px 13px;background:var(--surface-3);border-bottom:1px solid var(--border);font:11px var(--mono);color:var(--text-3)}
.editor-bar .dot-sep{width:3px;height:3px;border-radius:50%;background:var(--text-3)}
.editor-meta{margin-left:auto}
#editor{display:block;width:100%;min-height:430px;border:0;outline:0;resize:vertical;background:transparent;color:var(--text);padding:16px 18px;font:12.5px/1.75 var(--mono);tab-size:2}
#editor::placeholder{color:var(--text-3)}
.safety-note{display:flex;align-items:center;gap:7px;margin-top:10px;font-size:11.5px;color:var(--text-3)}
.safety-note .icon{width:14px;height:14px}
.safety-note b{color:var(--text-2);font-weight:650}

.inspector{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;grid-column:1/-1}
.insp-card{padding:16px;min-width:0}
.insp-card h3{margin:0 0 12px;font-size:12px;font-weight:700;display:flex;align-items:center;gap:8px;color:var(--text-2)}
.insp-card h3 .icon{width:15px;height:15px;color:var(--brand)}
.platform-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.pcard{border:1px solid var(--border);border-radius:10px;padding:10px;background:var(--surface-2);min-width:0}
.pcard .name{font-size:12px;font-weight:650;display:flex;align-items:center;gap:6px;margin-bottom:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pcard .name .icon{width:13px;height:13px;color:var(--text-3)}
.pcard .st{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;color:var(--text-3)}
.pcard .st.ok{color:var(--success)}
.pcard .st.warn{color:var(--danger)}
.pcard .st.off{color:var(--text-3)}
.pcard .cap{font:9.5px var(--mono);color:var(--text-3);margin-top:6px;overflow:hidden;text-overflow:ellipsis}
.report table{width:100%;border-collapse:separate;border-spacing:0;font-size:11.5px;border:1px solid var(--border);border-radius:9px;overflow:hidden}
.report th,.report td{padding:7px 9px;text-align:left;border-bottom:1px solid var(--border);vertical-align:top}
.report th{background:var(--surface-3);color:var(--text-2);font-weight:650;font-size:10.5px;letter-spacing:.04em;text-transform:uppercase}
.report tr:last-child td{border-bottom:0}
.report p{margin:0 0 8px;font-size:12px}
.report code{font:11px var(--mono);background:var(--surface-3);padding:1px 5px;border-radius:4px}
.warn-text{display:flex;align-items:flex-start;gap:6px;color:var(--warn)}
.warn-text .icon{width:14px;height:14px;margin-top:3px}
.status-tag{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:5px;font:10px var(--mono);white-space:nowrap}
.status-tag .dot{width:6px;height:6px}
.status-tag.ok{background:var(--success-soft);color:var(--success)}
.status-tag.ok .dot{background:var(--success)}
.status-tag.warn{background:var(--warn-soft);color:var(--warn)}
.status-tag.warn .dot{background:var(--warn)}
.status-tag.fail{background:var(--danger-soft);color:var(--danger)}
.status-tag.fail .dot{background:var(--danger)}
/* 运行结果：可展开的逐平台详情 */
.res-list{display:flex;flex-direction:column;gap:6px}
.res-row{border:1px solid var(--border);border-radius:9px;background:var(--surface-2);overflow:hidden}
.res-row summary{display:flex;align-items:center;gap:8px;padding:8px 10px;font-size:12px;cursor:pointer;list-style:none;user-select:none}
.res-row summary::-webkit-details-marker{display:none}
.res-row summary:hover{background:var(--surface-3)}
.res-row summary .chev{margin-left:auto;transition:transform .15s;color:var(--text-3);width:13px;height:13px}
.res-row[open] summary .chev{transform:rotate(90deg)}
.res-row summary .r-name{font-weight:650;min-width:64px}
.res-row summary .r-msg{color:var(--text-3);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.res-detail{padding:4px 12px 11px;border-top:1px dashed var(--border)}
.res-detail .kv{font-size:11.5px;color:var(--text-2);margin:7px 0;word-break:break-all}
.res-detail .kv b{color:var(--text-3);font-weight:600;margin-right:5px}
.res-detail .kv a{font:11px var(--mono)}
.res-detail pre{white-space:pre-wrap;word-break:break-word;max-height:160px;overflow:auto;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:8px;font:10.5px/1.6 var(--mono);color:var(--text-2);margin:6px 0}
.event-log{max-height:210px;overflow:auto;border:1px solid var(--border);border-radius:9px;background:var(--surface-2);padding:8px 10px;font:11px/1.7 var(--mono);color:var(--text-2)}
.log-row{display:flex;gap:8px;padding:3px 0;border-bottom:1px dashed var(--border)}
.log-row:last-child{border-bottom:0}
.log-row time{color:var(--text-3);flex:none}
.log-row.err{color:var(--danger)}
.log-row.ok{color:var(--success)}
.err-box{display:none;align-items:flex-start;gap:8px;padding:11px 12px;border-radius:10px;background:var(--danger-soft);border:1px solid var(--danger-border);color:var(--danger);font-size:12px;line-height:1.5}
.err-box.show{display:flex}
.err-box .icon{margin-top:2px}
.err-close{margin-left:auto;border:0;background:transparent;color:inherit;padding:0;line-height:1;font-size:16px}

.toast{position:fixed;top:76px;left:50%;transform:translate(-50%,-8px);display:flex;align-items:center;gap:8px;max-width:min(440px,calc(100vw - 32px));padding:10px 14px;border-radius:10px;background:#1b2130;color:#fff;font-size:12.5px;box-shadow:var(--shadow-lg);z-index:80;opacity:0;pointer-events:none;transition:opacity .18s,transform .18s}
.toast.show{opacity:1;transform:translate(-50%,0)}
.toast[data-type="success"]{background:#0f5138}
.toast[data-type="error"]{background:#8f2a22}
.toast[data-type="warn"]{background:#8a5a08}
.toast .icon{width:15px;height:15px}

.modal{display:none;position:fixed;inset:0;background:rgba(12,16,24,.55);backdrop-filter:blur(4px);z-index:70;align-items:center;justify-content:center;padding:20px}
.modal.show{display:flex}
.modal-box{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-xl);width:min(900px,100%);max-height:86vh;display:flex;flex-direction:column;box-shadow:var(--shadow-lg);overflow:hidden}
.modal-head{display:flex;align-items:center;gap:10px;padding:18px 20px;border-bottom:1px solid var(--border)}
.head-icon{width:34px;height:34px;border-radius:10px;background:var(--brand-soft);color:var(--brand);display:grid;place-items:center;flex:none}
.modal-head h3{margin:0;font-size:15px;font-weight:700}
.modal-close{margin-left:auto;border:0;background:transparent;color:var(--text-3);padding:6px;border-radius:8px;line-height:0}
.modal-close:hover{background:var(--surface-3);color:var(--text)}
.modal-body{padding:18px 20px;overflow:auto}
.modal-foot{display:flex;justify-content:flex-end;gap:8px;align-items:center;padding:14px 20px;border-top:1px solid var(--border);background:var(--surface-2)}
.sheet-card{border:1px solid var(--border);border-radius:var(--r-md);padding:13px;margin-bottom:12px;background:var(--surface-2)}
.sheet-card:last-child{margin-bottom:0}
.sheet-card h4{margin:0 0 8px;font-size:13px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sheet-kv{font-size:12px;margin-bottom:5px}
.sheet-kv b{color:var(--text-2);font-weight:650}
.sheet-card pre{white-space:pre-wrap;word-break:break-word;max-height:150px;overflow:auto;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:9px;font:11px/1.6 var(--mono);color:var(--text-2);margin:8px 0 0}
.pick-row{display:flex;align-items:center;gap:7px;font-size:12.5px;padding:6px 2px;cursor:pointer;border-radius:7px}
.pick-row:hover{background:var(--surface-2)}
.pick-row input{accent-color:var(--brand);width:15px;height:15px;cursor:pointer}
.pick-bar{display:flex;align-items:center;gap:10px;margin-bottom:10px;padding-bottom:10px;border-bottom:1px solid var(--border);font-size:12px;color:var(--text-2)}

/* 手动主题切换：覆盖系统偏好 */
html[data-theme="dark"]{
  color-scheme:dark;
  --bg:#0f1218;--bg-glow:radial-gradient(900px 480px at 12% -12%,#252149 0%,transparent 62%);
  --surface:#171b24;--surface-2:#1d222d;--surface-3:#262c39;
  --border:#2b3240;--border-strong:#3a4354;
  --text:#eef1f7;--text-2:#b2bbca;--text-3:#818c9f;
  --brand:#8b7dff;--brand-2:#a293ff;--brand-soft:#262248;--brand-border:#453d7a;
  --success:#5ad39a;--success-soft:#123326;--success-border:#2c6b4d;
  --warn:#f2b85c;--warn-soft:#3a2a12;--warn-border:#6b5226;
  --danger:#ff8a80;--danger-soft:#3b1c1c;--danger-border:#7a3636;
  --info:#7fb0ff;--info-soft:#162742;--info-border:#2f4f7d;
  --shadow-sm:0 1px 2px rgba(0,0,0,.3);--shadow-lg:0 24px 64px rgba(0,0,0,.55);
}
html[data-theme="light"]{
  color-scheme:light;
  --bg:#f6f7fb;--bg-glow:radial-gradient(1000px 520px at 12% -12%,#e9ebff 0%,transparent 62%);
  --surface:#fff;--surface-2:#f8f9fc;--surface-3:#eef1f6;
  --border:#e5e8ef;--border-strong:#d6dae4;
  --text:#151926;--text-2:#5a6474;--text-3:#8b95a7;
  --brand:#5145e8;--brand-2:#6d5df6;--brand-soft:#f0efff;--brand-border:#d7d3ff;
  --success:#087a4b;--success-soft:#eafaf1;--success-border:#b7e9cd;
  --warn:#a85c00;--warn-soft:#fff7e8;--warn-border:#f5d99b;
  --danger:#c8352b;--danger-soft:#fff0ef;--danger-border:#f6c5c1;
  --info:#2563eb;--info-soft:#eff6ff;--info-border:#c7dcff;
  --shadow-sm:0 1px 2px rgba(18,24,40,.04),0 1px 3px rgba(18,24,40,.05);
  --shadow-lg:0 24px 64px rgba(18,24,40,.22);
}
.banner{display:none;align-items:center;gap:8px;padding:9px 12px;border-radius:10px;background:var(--warn-soft);border:1px solid var(--warn-border);color:var(--warn);font-size:12px;margin-bottom:12px}
.banner.show{display:flex}
.banner .btn{margin-left:auto}
.banner .btn + .btn{margin-left:0}
.preview-shell{display:none;border:1px solid var(--border-strong);border-radius:var(--r-md);overflow:hidden;background:var(--surface);margin-top:12px}
.preview-shell.show{display:block}
.preview-bar{display:flex;align-items:center;gap:8px;padding:8px 13px;background:var(--surface-3);border-bottom:1px solid var(--border);font:11px var(--mono);color:var(--text-3)}
.preview-bar .stale{color:var(--warn)}
#preview-frame{display:block;width:100%;height:420px;border:0;background:#fff}
html[data-theme="dark"] #preview-frame{background:#1d222d}
.stat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}
.stat{border:1px solid var(--border);border-radius:10px;padding:9px 10px;background:var(--surface-2);min-width:0}
.stat b{display:block;font:650 17px var(--mono);font-variant-numeric:tabular-nums}
.stat span{font-size:10.5px;color:var(--text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
@keyframes pulse{50%{opacity:.35}}
@media (min-width:1360px){
  .layout{grid-template-columns:272px minmax(0,1fr) 320px}
  .inspector{grid-column:auto;display:flex;flex-direction:column;position:sticky;top:84px;max-height:calc(100vh - 106px);overflow:auto}
}
@media (max-width:900px){
  .topbar{padding:0 16px}
  .btn-menu{display:inline-grid}
  .sub{display:none}
  .layout{grid-template-columns:1fr;margin:14px auto;padding:0 14px;gap:14px}
  .side{position:fixed;top:0;left:0;bottom:0;width:min(320px,86vw);max-height:none;border-radius:0;transform:translateX(-102%);transition:transform .2s;z-index:36;box-shadow:var(--shadow-lg)}
  .layout.side-open .side{transform:none}
  .layout.side-open .side-backdrop{display:block}
  .side-backdrop{position:fixed;inset:0;background:rgba(12,16,24,.45);z-index:35}
  .side-close{display:inline-grid}
  .main{padding:16px}
  .inspector{grid-template-columns:1fr}
  .stepper{grid-template-columns:repeat(2,1fr)}
  .live-toggle{margin-left:0;width:100%;justify-content:flex-start}
  .modal{padding:0}
  .modal-box{width:100%;height:100%;max-height:none;border-radius:0}
}
@media (max-width:600px){
  .local .label{display:none}
  .platform-grid{grid-template-columns:1fr}
  .stepper{gap:4px;padding:8px}
  .step{font-size:10.5px;gap:5px;padding:5px}
  #editor{min-height:360px}
  .toolbar .btn{flex:1 1 auto}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;scroll-behavior:auto!important}}
</style>
</head>
<body>
<a class="skip-link" href="#editor">跳到编辑器</a>
<svg class="svg-sprite" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
  <symbol id="i-file" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></symbol>
  <symbol id="i-link" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></symbol>
  <symbol id="i-history" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
  <symbol id="i-save" viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></symbol>
  <symbol id="i-check" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></symbol>
  <symbol id="i-shield" viewBox="0 0 24 24"><path d="M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/></symbol>
  <symbol id="i-play" viewBox="0 0 24 24"><path d="m7 4 12 8-12 8z"/></symbol>
  <symbol id="i-alert" viewBox="0 0 24 24"><path d="M12 3 2 20h20z"/><path d="M12 9v5M12 17h.01"/></symbol>
  <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></symbol>
  <symbol id="i-close" viewBox="0 0 24 24"><path d="M6 6 18 18M18 6 6 18"/></symbol>
  <symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></symbol>
  <symbol id="i-doc-check" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5m-8 8 2 2 4-4"/></symbol>
  <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></symbol>
  <symbol id="i-refresh" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/></symbol>
  <symbol id="i-external" viewBox="0 0 24 24"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/></symbol>
  <symbol id="i-chev-r" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></symbol>
  <symbol id="i-theme" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></symbol>
  <symbol id="i-bell" viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></symbol>
  <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></symbol>
</svg>

<div class="topbar">
  <button class="icon-btn btn-menu" id="btn-menu" aria-label="打开侧栏" aria-expanded="false"><svg class="icon" aria-hidden="true"><use href="#i-menu"/></svg></button>
  <div class="logo">md</div><span class="brand">mdpub</span><span class="sub">本机发布台</span>
  <div class="top-actions">
    <span class="activity num" id="activity"><span class="spinner" aria-hidden="true"></span><span id="activity-text">运行中</span></span>
    <button class="icon-btn" id="btn-theme" aria-label="切换主题" title="切换主题：跟随系统 / 亮色 / 暗色"><svg class="icon" aria-hidden="true"><use href="#i-theme"/></svg></button>
    <button class="icon-btn" id="btn-notify" aria-label="开启桌面通知" title="一键发布结束后发送系统通知"><svg class="icon" aria-hidden="true"><use href="#i-bell"/></svg></button>
    <span class="local"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg><span class="label">仅本机 · 127.0.0.1 · 无云端</span></span>
  </div>
</div>

<div class="layout" id="layout">
  <div class="side-backdrop" id="side-backdrop" aria-hidden="true"></div>
  <aside class="card side" aria-label="工作区侧栏">
    <div class="side-head">
      <span class="side-title">工作区</span>
      <button class="icon-btn side-close" id="btn-close-side" aria-label="关闭侧栏"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button>
    </div>
    <div class="side-sub">本地文件 · 无需云端</div>

    <div class="section-label"><svg class="icon" aria-hidden="true"><use href="#i-file"/></svg>文章<span class="count num" id="article-count"></span></div>
    <div class="search-box">
      <svg class="icon" aria-hidden="true"><use href="#i-search"/></svg>
      <input type="search" id="article-search" placeholder="搜索文章…" aria-label="搜索文章">
      <kbd>/</kbd>
    </div>
    <div id="articles"><div class="skel skel-item"></div><div class="skel skel-item"></div><div class="skel skel-item" style="width:80%"></div></div>

    <div class="section-label"><svg class="icon" aria-hidden="true"><use href="#i-link"/></svg>平台连接</div>
    <div id="platforms"><div class="skel skel-item" style="height:26px"></div><div class="skel skel-item" style="height:26px"></div><div class="skel skel-item" style="height:26px"></div><div class="skel skel-item" style="height:26px"></div></div>
    <div class="cred-box">
      <div class="section-label" style="margin-top:0">凭据</div>
      <div id="cred-list"></div>
      <div class="cred-row" style="border-top:1px solid var(--border);margin-top:8px;padding-top:9px">
        <select id="cred-clear-platform" class="cred-form" style="display:block;width:auto;flex:1;padding:5px 7px" aria-label="选择要清除凭据的平台"></select>
        <button class="link-btn" id="cred-clear">清除凭据</button>
      </div>
      <div class="cred-form" id="cred-form"></div>
    </div>

    <div class="cred-box">
      <div class="section-label" style="margin-top:0"><svg class="icon" aria-hidden="true"><use href="#i-history"/></svg>运行历史</div>
      <div id="runs"><div class="skel skel-item" style="height:30px"></div><div class="skel skel-item" style="height:30px;width:85%"></div></div>
    </div>
  </aside>

  <main class="card main">
    <div class="doc-head">
      <h1 id="doc-title">选择一篇文章</h1>
      <span class="badge" id="doc-badge"></span>
      <span class="badge" id="run-mode">演练模式</span>
      <span class="dirty" id="dirty-indicator"><svg class="icon" aria-hidden="true"><use href="#i-alert"/></svg>未保存</span>
    </div>

    <div class="banner" id="draft-banner" role="status">
      <svg class="icon" aria-hidden="true"><use href="#i-history"/></svg>
      <span id="draft-banner-text"></span>
      <button class="btn sm" id="draft-restore"><span class="btn-label">恢复本地草稿</span></button>
      <button class="btn sm" id="draft-discard"><span class="btn-label">丢弃</span></button>
    </div>

    <div class="stepper" aria-label="发布流程">
      <div class="step" id="step-1"><span class="step-num">1</span><span class="step-label">写作保存</span></div>
      <div class="step" id="step-2"><span class="step-num">2</span><span class="step-label">字段校验</span></div>
      <div class="step" id="step-3"><span class="step-num">3</span><span class="step-label">生成草稿</span></div>
      <div class="step" id="step-4"><span class="step-num">4</span><span class="step-label">确认发布</span></div>
    </div>

    <div class="toolbar">
      <button class="btn" id="btn-new"><svg class="icon" aria-hidden="true"><use href="#i-plus"/></svg><span class="btn-label">新建文章</span></button>
      <button class="btn" id="btn-save"><svg class="icon" aria-hidden="true"><use href="#i-save"/></svg><span class="btn-label">保存</span></button>
      <button class="btn" id="btn-validate"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg><span class="btn-label">校验</span></button>
      <button class="btn" id="btn-doctor"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg><span class="btn-label">自检</span></button>
      <button class="btn primary" id="btn-publish-all"><svg class="icon" aria-hidden="true"><use href="#i-play"/></svg><span class="btn-label">一键发布</span></button>
      <button class="btn" id="btn-draft"><svg class="icon" aria-hidden="true"><use href="#i-play"/></svg><span class="btn-label">生成草稿</span></button>
      <button class="btn" id="btn-force" disabled><svg class="icon" aria-hidden="true"><use href="#i-history"/></svg><span class="btn-label">强制重跑</span></button>
      <button class="btn danger" id="btn-publish" disabled><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg><span class="btn-label">确认发布</span></button>
      <button class="btn" id="btn-retry" disabled><svg class="icon" aria-hidden="true"><use href="#i-refresh"/></svg><span class="btn-label">重跑失败平台</span></button>
      <label class="live-toggle" id="live-toggle" title="勾选后才会真正调用平台接口；默认全程演练，不改动任何平台状态">
        <input type="checkbox" id="chk-live">
        <span class="switch" aria-hidden="true"></span>
        <span id="mode-label">演练模式</span>
      </label>
    </div>

    <div class="editor-shell">
      <div class="editor-bar">
        <span>Markdown</span><span class="dot-sep"></span><span id="save-state">就绪</span>
        <button class="link-btn" id="btn-preview" style="margin-left:8px">预览</button>
        <span class="editor-meta num" id="editor-meta">0 行 · 0 字符</span>
      </div>
      <textarea id="editor" aria-label="Markdown 编辑器" placeholder="选择左侧文章，或点「新建文章」开始写 Markdown…"></textarea>
    </div>
    <div class="preview-shell" id="preview-shell">
      <div class="preview-bar"><svg class="icon" aria-hidden="true"><use href="#i-eye"/></svg><span>渲染预览 · 脚本已在沙箱中禁用</span><span class="stale" id="preview-stale" hidden>内容有改动，输入暂停后自动刷新</span></div>
      <iframe id="preview-frame" title="Markdown 渲染预览" sandbox=""></iframe>
    </div>
    <div class="safety-note"><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg><span>所有操作仅在本机执行 · <b>默认演练</b>，不改动任何平台状态 · <kbd>⌘/Ctrl+S</kbd> 保存 · <kbd>/</kbd> 搜索文章</span></div>
  </main>

  <div class="inspector">
    <div class="card insp-card" id="stats-card">
      <h3><svg class="icon" aria-hidden="true"><use href="#i-history"/></svg>发布概览</h3>
      <div class="stat-grid" id="stat-grid"><div class="skel skel-item" style="height:44px"></div><div class="skel skel-item" style="height:44px"></div><div class="skel skel-item" style="height:44px"></div><div class="skel skel-item" style="height:44px"></div></div>
      <button class="btn sm" id="btn-export-log" disabled><svg class="icon" aria-hidden="true"><use href="#i-save"/></svg><span class="btn-label">导出当前运行日志</span></button>
    </div>
    <div class="card insp-card" id="err-box" role="alert" style="grid-column:1/-1">
      <svg class="icon" aria-hidden="true"><use href="#i-alert"/></svg><span id="err-text"></span>
      <button class="err-close" id="err-close" aria-label="关闭错误提示">×</button>
    </div>
    <div class="card insp-card">
      <h3><svg class="icon" aria-hidden="true"><use href="#i-link"/></svg>平台状态</h3>
      <div class="platform-grid" id="platform-grid"></div>
    </div>
    <div class="card insp-card" id="doctor-section" style="display:none">
      <h3><svg class="icon" aria-hidden="true"><use href="#i-shield"/></svg>自检结果</h3><div class="report" id="doctor-report"></div>
    </div>
    <div class="card insp-card" id="validation-section" style="display:none">
      <h3><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>校验结果</h3><div class="report" id="validation-report"></div>
    </div>
    <div class="card insp-card" id="result-section" style="display:none">
      <h3><svg class="icon" aria-hidden="true"><use href="#i-doc-check"/></svg>运行结果</h3><div class="report" id="result-report"></div>
    </div>
    <div class="card insp-card">
      <h3><svg class="icon" aria-hidden="true"><use href="#i-history"/></svg>事件日志</h3>
      <div class="event-log" id="log"><div class="log-row"><time>--:--:--</time><span>就绪 · 所有操作仅在本机执行</span></div></div>
    </div>
  </div>
</div>

<div class="modal" id="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
  <div class="modal-box">
    <div class="modal-head">
      <span class="head-icon"><svg class="icon" aria-hidden="true"><use href="#i-doc-check"/></svg></span>
      <h3 id="confirm-title">确认单 · 发表前核对</h3>
      <span class="badge" id="confirm-mode"></span>
      <button class="modal-close" id="confirm-close" aria-label="关闭确认单"><svg class="icon" aria-hidden="true"><use href="#i-close"/></svg></button>
    </div>
    <div class="modal-body" id="confirm-body"></div>
    <div class="modal-foot">
      <button class="btn" id="confirm-cancel"><span class="btn-label">取消</span></button>
      <button class="btn primary" id="confirm-go"><span class="btn-label">确认继续</span></button>
    </div>
  </div>
</div>

<div class="toast" id="toast" role="status" aria-live="polite" data-type="info"><svg class="icon" id="toast-icon" aria-hidden="true"><use href="#i-info"/></svg><span id="toast-text"></span></div>
<script>
(function(){
  var $=function(s){return document.querySelector(s)};
  var $$=function(s){return Array.prototype.slice.call(document.querySelectorAll(s))};
  function icon(name){return '<svg class="icon" aria-hidden="true"><use href="#i-'+name+'"/></svg>'}
  var state={articles:[],articleFilter:'',current:null,platforms:[],runId:null,results:{},taskDetails:{},selected:[],loginJobs:{},runs:[],confirmLive:false,confirmPlatforms:[],validated:false,confirmed:false,savedContent:'',pollTimer:null,previewVisible:false,previewTimer:null,autosaveTimer:null,pendingDraft:null};
  var ALL=['juejin','csdn','zhihu','wechat'];
  var NAMES={juejin:'稀土掘金',csdn:'CSDN',zhihu:'知乎',wechat:'公众号'};
  var STATUS_LABEL={published:'已发表','manual-required':'需人工发表',failed:'失败',skipped:'已跳过',awaiting_confirm:'待确认',drafted:'草稿就绪',dryrun:'演练'};
  var toastTimer=null,lastFocus=null;

  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
  function log(msg,kind){var el=$('#log');var row=document.createElement('div');row.className='log-row'+(kind?' '+kind:'');var t=document.createElement('time');t.textContent=new Date().toLocaleTimeString();var s=document.createElement('span');s.textContent=msg;row.appendChild(t);row.appendChild(s);el.insertBefore(row,el.firstChild);}
  function showError(msg){$('#err-text').textContent=msg;$('#err-box').classList.add('show');$('#err-box').scrollIntoView({block:'nearest'});}
  function clearError(){$('#err-box').classList.remove('show');$('#err-text').textContent='';}
  function toast(msg,type){type=type||'info';var t=$('#toast');t.dataset.type=type;$('#toast-icon').setAttribute('href','#i-'+(type==='success'?'check':type==='info'?'info':'alert'));$('#toast-text').textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.classList.remove('show')},2600);}
  function setBusy(btn,busy,busyText,normalText){var label=btn.querySelector('.btn-label');if(label)label.textContent=busy?busyText:normalText;btn.disabled=busy;if(busy)btn.setAttribute('aria-busy','true');else btn.removeAttribute('aria-busy');}
  function setActivity(on,text){var el=$('#activity');el.classList.toggle('show',!!on);if(text)$('#activity-text').textContent=text;}
  function statusTag(status){var cls=status==='published'?'ok':(status==='failed'||status==='manual-required')?'fail':(status==='skipped'||status==='dryrun')?'warn':'ok';
    var label=STATUS_LABEL[status]||status;
    return '<span class="status-tag '+cls+'"><span class="dot"></span>'+esc(label)+'</span>';}
  function humanMessage(s){if(!s)return '';var t=String(s).trim();
    if(t.charAt(0)==='{'){try{var o=JSON.parse(t);return o.message||o.status||t;}catch(e){}}
    return t;}

  /* ---------- 主题切换：跟随系统 / 亮色 / 暗色 ---------- */
  function applyTheme(mode){var root=document.documentElement;if(mode==='auto')root.removeAttribute('data-theme');else root.setAttribute('data-theme',mode);try{localStorage.setItem('mdpub-theme',mode);}catch(e){}}
  var themeMode='auto';try{themeMode=localStorage.getItem('mdpub-theme')||'auto';}catch(e){}
  applyTheme(themeMode);
  $('#btn-theme').onclick=function(){themeMode=themeMode==='auto'?'light':(themeMode==='light'?'dark':'auto');applyTheme(themeMode);toast('主题：'+(themeMode==='auto'?'跟随系统':themeMode==='light'?'亮色':'暗色'));};

  /* ---------- 桌面通知：一键发布结束后提醒 ---------- */
  function notifyEnabled(){return typeof Notification!=='undefined'&&Notification.permission==='granted';}
  function refreshNotifyBtn(){var b=$('#btn-notify');var on=notifyEnabled();b.style.color=on?'var(--success)':'';b.title=on?'桌面通知已开启':'一键发布结束后发送系统通知';}
  refreshNotifyBtn();
  $('#btn-notify').onclick=async function(){
    if(typeof Notification==='undefined'){toast('此浏览器不支持桌面通知','warn');return;}
    if(Notification.permission==='granted'){refreshNotifyBtn();toast('桌面通知已开启','success');return;}
    var p=await Notification.requestPermission();
    if(p==='granted'){toast('桌面通知已开启','success');}else{toast('通知权限未授予','warn');}
    refreshNotifyBtn();};
  function notifyRunEnd(results){if(!notifyEnabled())return;var failed=0,manual=0;
    for(var p in results||{}){var s=(results[p]||{}).status;if(s==='failed')failed++;else if(s==='manual-required')manual++;}
    var title=failed?'mdpub：发布有失败':'mdpub：发布完成';
    var body=failed?failed+' 个平台失败，请回到发布台查看详情并重跑':(manual?'有平台需人工确认':'所有平台已处理完毕');
    try{new Notification(title,{body:body});}catch(e){}}

  /* ---------- 本地草稿自动保存（防丢稿） ---------- */
  function draftKey(name){return 'mdpub-draft:'+name;}
  function queueAutosave(){clearTimeout(state.autosaveTimer);state.autosaveTimer=setTimeout(function(){
    if(!state.current)return;try{localStorage.setItem(draftKey(state.current),JSON.stringify({content:$('#editor').value,at:Date.now()}));}catch(e){}},1500);}
  function checkLocalDraft(name){var box=$('#draft-banner');var raw='';try{raw=localStorage.getItem(draftKey(name))||'';}catch(e){}
    state.pendingDraft=null;box.classList.remove('show');
    if(!raw)return;var d;try{d=JSON.parse(raw);}catch(e){return;}
    if(!d||typeof d.content!=='string'||!d.content||d.content===$('#editor').value)return;
    state.pendingDraft=d.content;
    $('#draft-banner-text').textContent='检测到 '+new Date(d.at).toLocaleString()+' 的未保存本地草稿（与当前文件不同）';
    box.classList.add('show');}
  $('#draft-restore').onclick=function(){if(state.pendingDraft==null)return;$('#editor').value=state.pendingDraft;updateEditorMeta();$('#draft-banner').classList.remove('show');state.pendingDraft=null;toast('已恢复本地草稿，记得保存','warn');};
  $('#draft-discard').onclick=function(){if(state.current){try{localStorage.removeItem(draftKey(state.current));}catch(e){}}$('#draft-banner').classList.remove('show');state.pendingDraft=null;toast('已丢弃本地草稿');};

  /* ---------- Markdown 实时预览（sandbox iframe，脚本禁用） ---------- */
  function renderPreviewNow(){var v=$('#editor').value;
    api('/api/render',{method:'POST',body:{content:v}}).then(function(r){if(!r.ok)return;
      var html=r.data.html;
      var doc='<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font:14px/1.7 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1f2430;margin:16px}pre{background:#f4f5f8;padding:10px;border-radius:8px;overflow:auto;font-size:12px}code{background:#f4f5f8;padding:1px 4px;border-radius:4px;font-size:12px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #d9dde5;padding:6px 9px;font-size:13px}img{max-width:100%}blockquote{border-left:3px solid #c9cdf6;margin:0;padding:2px 12px;color:#5a6474}h1,h2,h3{line-height:1.4}</style></head><body>'+html+'</body></html>';
      $('#preview-frame').setAttribute('srcdoc',doc);$('#preview-stale').hidden=true;}).catch(function(){});}
  function queuePreview(){if(!state.previewVisible)return;$('#preview-stale').hidden=false;clearTimeout(state.previewTimer);state.previewTimer=setTimeout(renderPreviewNow,500);}
  $('#btn-preview').onclick=function(){state.previewVisible=!state.previewVisible;
    $('#preview-shell').classList.toggle('show',state.previewVisible);
    this.textContent=state.previewVisible?'收起预览':'预览';
    if(state.previewVisible)renderPreviewNow();};

  /* ---------- 发布概览 ---------- */
  function renderStats(){var g=$('#stat-grid');if(!g)return;
    var pubCount=0;for(var i=0;i<state.articles.length;i++)pubCount+=(state.articles[i].published||[]).length;
    var total=0,published=0;
    for(var j=0;j<state.runs.length;j++){var ps=state.runs[j].platforms||[];for(var k=0;k<ps.length;k++){total++;if(ps[k].status==='published')published++;}}
    var rate=total?Math.round(published/total*100):0;
    var online=0;for(var m=0;m<state.platforms.length;m++){if(state.platforms[m].hasCredential)online++;}
    g.innerHTML='<div class="stat"><b class="num">'+state.articles.length+'</b><span>文章</span></div>'
      +'<div class="stat"><b class="num">'+pubCount+'</b><span>已发布平台次</span></div>'
      +'<div class="stat"><b class="num">'+rate+'%</b><span>任务发表率（近 '+total+' 个任务）</span></div>'
      +'<div class="stat"><b class="num">'+online+' / '+state.platforms.length+'</b><span>平台已连接</span></div>';}

  /* ---------- 导出当前运行日志 ---------- */
  $('#btn-export-log').onclick=function(){if(!state.runId)return;
    var payload={runId:state.runId,exportedAt:new Date().toISOString(),results:state.results,tasks:state.taskDetails};
    var blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
    var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=state.runId+'-log.json';document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(a.href)},1000);
    toast('运行日志已导出','success');};
  async function api(path,opts){opts=opts||{};var headers={};var meta=document.querySelector('meta[name="csrf-token"]');
    if(meta)headers['X-MDPUB-Token']=meta.getAttribute('content');
    if(opts.body){opts.body=JSON.stringify(opts.body);headers['Content-Type']='application/json';}
    opts.headers=Object.assign(headers,opts.headers||{});var r=await fetch(path,opts);return r.json();}

  function updateEditorMeta(){var v=$('#editor').value;var lines=v.split('\\n').length;var chars=v.length;$('#editor-meta').textContent=lines+' 行 · '+chars+' 字符';var dirty=!!state.current&&v!==state.savedContent;$('#dirty-indicator').classList.toggle('show',dirty);$('#save-state').textContent=!state.current?'就绪':(dirty?'有未保存改动':'已保存');}
  function renderStepper(){var done=[!!state.current,state.validated,!!state.runId,state.confirmed];var active=-1;for(var i=0;i<done.length;i++){if(!done[i]){active=i;break;}}[1,2,3,4].forEach(function(n,idx){var el=$('#step-'+n);el.classList.toggle('done',done[idx]);el.classList.toggle('active',idx===active);});}
  function openSide(){$('#layout').classList.add('side-open');$('#btn-menu').setAttribute('aria-expanded','true');}
  function closeSide(){$('#layout').classList.remove('side-open');$('#btn-menu').setAttribute('aria-expanded','false');}
  function openModal(){lastFocus=document.activeElement;$('#confirm-modal').classList.add('show');document.body.style.overflow='hidden';setTimeout(function(){$('#confirm-go').focus()},0);}
  function closeModal(){$('#confirm-modal').classList.remove('show');document.body.style.overflow='';if(lastFocus&&lastFocus.focus)lastFocus.focus();}

  function articleMatches(a){var q=state.articleFilter.trim().toLowerCase();if(!q)return true;
    return a.name.toLowerCase().indexOf(q)>=0||(a.title||'').toLowerCase().indexOf(q)>=0;}
  function renderArticles(){var list=state.articles.filter(articleMatches);
    $('#article-count').textContent=list.length+(list.length!==state.articles.length?' / '+state.articles.length:'');
    $('#articles').innerHTML=list.map(function(a){var pub=a.published||[];
      var dots=pub.length?'<span class="pub-dots" title="已发布：'+esc(pub.map(function(p){return NAMES[p]||p}).join('、'))+'">'+pub.map(function(p){return '<span class="pub-dot" title="'+esc(NAMES[p]||p)+' 已发表"></span>'}).join('')+'</span>':'';
      return '<button class="article-item" data-name="'+esc(a.name)+'"><span class="a-title">'+esc(a.title||a.name)+'</span><small>'+esc(a.name)+' · '+esc(new Date(a.modifiedAt).toLocaleDateString())+dots+'</small></button>';}).join('')
      ||(state.articles.length?'<div class="empty">没有匹配「'+esc(state.articleFilter)+'」的文章</div>'
      :'<div class="empty-icon">'+icon('file')+'<span>暂无文章<br>点右上「新建文章」开始写作</span></div>');
    $$('#articles .article-item').forEach(function(b){b.onclick=function(){selectArticle(b.dataset.name)};});}

  async function loadArticles(){$('#articles').innerHTML='<div class="skel skel-item"></div><div class="skel skel-item"></div>';
    var r=await api('/api/articles');state.articles=r.data||[];renderArticles();renderStats();
    if(state.articles.length&&!state.current)await selectArticle(state.articles[0].name);}

  async function loadPlatforms(){var r=await api('/api/platforms');state.platforms=r.data||[];
    $('#platforms').innerHTML=state.platforms.map(function(p){var busy=state.loginJobs[p.id]&&(state.loginJobs[p.id].state==='starting'||state.loginJobs[p.id].state==='waiting');
      return '<div class="plat-line'+(p.hasCredential?' connected':'')+(busy?' busy':'')+'"><span class="plat-name"><span class="plat-dot"></span>'+NAMES[p.id]+(p.implemented?'':' <span class="muted">未实现</span>')+'</span><span class="plat-state">'+(busy?'登录中':(p.hasCredential?'已连接':'未连接'))+'</span></div>';}).join('')||'<div class="empty">暂无平台</div>';
    renderPlatformGrid();renderCredList();renderStats();}

  function renderPlatformGrid(){var implemented=state.platforms.filter(function(p){return p.implemented});
    $('#platform-grid').innerHTML=implemented.map(function(p){var st=state.results[p.id];var cls=!st?'off':((st.status==='failed'||st.status==='manual-required')?'warn':(st.status==='skipped'?'off':'ok'));var label=!st?'待处理':esc(STATUS_LABEL[st.status]||st.status);
      var auth=p.authStatus||'unknown';var authLabel=auth==='valid'?'已验证':(auth==='invalid'?'已失效':'未知');
      var authCls=auth==='valid'?'ok':(auth==='invalid'?'warn':'off');
      return '<div class="pcard"><div class="name">'+icon('link')+NAMES[p.id]+'</div><span class="st '+cls+'"><span class="dot"></span>'+label+'</span><div class="cap">凭据 <span class="'+authCls+'">'+authLabel+'</span> · v'+esc(p.version||'?')+'</div></div>';}).join('');}

  var CRED_FIELDS={
    juejin:[['storageState','会话凭据 JSON（storageState）']],
    csdn:[['storageState','会话凭据 JSON（storageState）']],
    zhihu:[['storageState','会话凭据 JSON（storageState）']],
    wechat:[['storageState','会话凭据 JSON（storageState）']]
  };
  var CRED_HINTS={
    wechat:'公众号凭据仅用于本地草稿流程，发表仍需在本机手动确认。'
  };

  function renderCredList(){var impl=state.platforms.filter(function(p){return p.implemented});
    $('#cred-list').innerHTML=impl.map(function(p){
      var st=state.loginJobs[p.id];var busy=st&&(st.state==='starting'||st.state==='waiting');
      var auth=p.authStatus;var cls=p.hasCredential?(auth==='valid'?'ok':(auth==='invalid'?'off':'busy')):'off';
      var tag=!p.hasCredential?'○ 未配置':(busy?'◌ 登录中…':(auth==='valid'?'● 已验证':(auth==='invalid'?'● 已失效':'● 待验证')));
      var link=busy?'<span class="muted">处理中</span>':'<button class="link-btn" data-plat="'+p.id+'" aria-label="连接 '+esc(NAMES[p.id])+'">'+(p.hasCredential?'重新连接':'连接 ›')+'</button>';
      var hint=(p.message&&auth==='invalid')?' title="'+esc(p.message)+'"':'';
      return '<div class="cred-row"'+hint+'><span>'+NAMES[p.id]+' <span class="'+cls+'">'+tag+'</span></span>'+link+'</div>'
    }).join('')||'<div class="empty">暂无已实现平台</div>';
    $$('#cred-list button[data-plat]').forEach(function(b){b.onclick=function(){startLogin(b.dataset.plat)};});
    var clear=$('#cred-clear-platform');var selected=clear.value;
    clear.innerHTML=impl.map(function(p){return '<option value="'+p.id+'">'+esc(NAMES[p.id])+'</option>'}).join('');
    if(selected&&impl.some(function(p){return p.id===selected}))clear.value=selected;
    var manual=document.createElement('div');manual.style.cssText='margin-top:8px;font-size:10.5px;color:var(--text-3)';
    manual.innerHTML='连接失败？<button class="link-btn" id="manual-link">手动填凭据 ›</button>';
    $('#cred-list').appendChild(manual);
    $('#manual-link').onclick=function(){openCredForm(impl.length?impl[0].id:'juejin')};}

  function startLogin(platform){var form=$('#cred-form');form.classList.remove('open');
    toast('正在打开浏览器，请在弹出窗口中登录');
    log('启动 '+NAMES[platform]+' 浏览器登录引导');
    api('/api/login/start',{method:'POST',body:{platform:platform}}).then(function(r){
      if(!r.ok){toast(r.error,'error');log('启动失败：'+r.error,'err');return;}
      pollLogin(platform);
    });}

  function pollLogin(platform){var timer=setInterval(async function(){
    var r=await api('/api/login/status?platform='+encodeURIComponent(platform));
    if(!r.ok){clearInterval(timer);return;}
    var s=r.data;state.loginJobs[platform]=s;renderCredList();loadPlatforms();
    if(s.state==='starting'||s.state==='waiting')return;
    clearInterval(timer);
    if(s.state==='success'){toast(NAMES[platform]+' 已连接','success');log(NAMES[platform]+' 凭据已保存','ok');}
    else if(s.state==='cancelled'){log(s.message);toast('已取消登录','warn');}
    else{toast('登录未完成：'+s.message,'error');log('登录失败：'+s.message,'err');if(s.detail)log(s.detail,'err');}
  },2000);}

  function openCredForm(platform){var fields=CRED_FIELDS[platform]||[];var form=$('#cred-form');
    var hint=CRED_HINTS[platform]||'凭据经加密后仅保存在本机，不会上传。';
    var html='<div style="font-size:11.5px;font-weight:650;color:var(--text-2)">配置 '+NAMES[platform]+' 凭据</div>';
    html+='<div class="hint">'+esc(hint)+'</div>';
    for(var i=0;i<fields.length;i++){var key=fields[i][0];var label=fields[i][1];
      html+='<div><label>'+esc(label)+'</label>';
      if(key==='storageState')html+='<textarea data-key="storageState" rows="4" placeholder=\\'{"cookies":[],"origins":[]}\\'></textarea>';
      else html+='<input data-key="'+key+'" type="'+(key==='token'?'password':'text')+'" placeholder="'+esc(label)+'" autocomplete="off">';
      html+='</div>';}
    html+='<div class="actions"><button class="btn primary" id="cred-save"><span class="btn-label">保存</span></button><button class="btn" id="cred-cancel"><span class="btn-label">取消</span></button></div>';
    form.innerHTML=html;form.classList.add('open');
    $('#cred-save').onclick=function(){saveCred(platform)};
    $('#cred-cancel').onclick=function(){form.classList.remove('open')};}

  async function saveCred(platform){var form=$('#cred-form');var values={};var empty=false;
    $$('#cred-form input[data-key],#cred-form textarea[data-key]').forEach(function(inp){var v=inp.value.trim();if(!v)empty=true;values[inp.dataset.key]=v;});
    if(empty){toast('请填全所有字段','warn');return;}
    var r=await api('/api/credential',{method:'POST',body:{platform:platform,values:values}});
    if(!r.ok){toast('保存失败：'+r.error,'error');showError(r.error);return;}
    toast(NAMES[platform]+' 凭据已加密保存','success');log(NAMES[platform]+' 凭据已更新','ok');
    form.classList.remove('open');await loadPlatforms();}

  async function selectArticle(name){var r=await api('/api/article?name='+encodeURIComponent(name));if(!r.ok){toast(r.error,'error');return;}
    cancelPolling();
    state.current=name;state.savedContent=r.data.content;state.validated=false;state.confirmed=false;state.runId=null;state.results={};state.taskDetails={};
    $('#editor').value=r.data.content;$('#doc-title').textContent=r.data.title||name;
    $('#btn-export-log').disabled=true;
    checkLocalDraft(name);if(state.previewVisible)renderPreviewNow();
    $('#doc-badge').textContent=Math.round(r.data.content.length/1024*10)/10+' KB';
    $('#validation-section').style.display='none';$('#result-section').style.display='none';$('#doctor-section').style.display='none';
    $('#btn-publish').disabled=true;$('#btn-force').disabled=true;$('#btn-retry').disabled=true;
    $('#run-mode').textContent=($('#chk-live')&&$('#chk-live').checked)?'真实模式':'演练模式';
    $$('.article-item').forEach(function(b){b.classList.toggle('active',b.dataset.name===name)});
    updateEditorMeta();renderStepper();renderPlatformGrid();clearError();closeSide();
    log('已载入 '+name,'ok');}

  async function validate(){if(!state.current){toast('请先选择文章','warn');return;}
    var btn=$('#btn-validate');setBusy(btn,true,'校验中…','校验');
    var r;
    try{r=await api('/api/validate',{method:'POST',body:{name:state.current,platforms:ALL}});}
    catch(e){showError('请求失败：'+e.message);toast('请求失败','error');return;}
    finally{setBusy(btn,false,'校验中…','校验');}
    if(!r.ok){toast(r.error,'error');showError(r.error);return;}
    var d=r.data;var html='<p><b>'+esc(d.title)+'</b> · '+esc(d.tags.join(' / '))+'</p>';
    for(var w of d.warnings)html+='<p class="warn-text">'+icon('alert')+esc(w)+'</p>';
    html+='<table><tr><th>平台</th><th>结果</th></tr>';
    for(var p of ALL){var v=d.validations[p];if(!v)continue;var ok=v.errors.length===0;
      html+='<tr><td>'+NAMES[p]+'</td><td>'+(ok?'<span class="status-tag ok"><span class="dot"></span>通过</span>':'<span class="status-tag fail"><span class="dot"></span>'+esc(v.errors.join(';'))+'</span>')+'</td></tr>';}
    html+='</table>';$('#validation-report').innerHTML=html;$('#validation-section').style.display='block';
    state.validated=true;renderStepper();log('校验完成','ok');toast('校验完成','success');}

  function renderResultsTable(results,runId){var counts={published:0,'manual-required':0,failed:0,skipped:0,other:0};
    for(var p of Object.keys(results||{})){var s=(results[p]||{}).status;if(s in counts)counts[s]++;else counts.other++;}
    var html='<p class="num">汇总：已发表 '+counts.published+' · 待人工 '+counts['manual-required']+' · 失败 '+counts.failed+' · 跳过 '+counts.skipped+(counts.other?' · 其他 '+counts.other:'')+'<span style="color:var(--text-3)"> · 运行 <code>'+esc(runId||'')+'</code></span></p>';
    var hasFailed=counts.failed>0||counts['manual-required']>0||counts.skipped>0;
    $('#btn-retry').disabled=!hasFailed;
    html+='<div class="res-list">';
    for(var p of Object.keys(results||{})){var x=results[p];var det=state.taskDetails[p]||{};
      var url=det.draftUrl||det.url||x.url||'';var detail=humanMessage(x.message||det.error||'');
      html+='<details class="res-row"><summary><span class="r-name">'+esc(NAMES[p]||p)+'</span>'+statusTag(x.status)
        +'<span class="r-msg">'+esc((detail||'').replace(/\\s+/g,' ').slice(0,60))+'</span>'
        +'<svg class="icon chev" aria-hidden="true"><use href="#i-chev-r"/></svg></summary>';
      html+='<div class="res-detail">';
      if(detail)html+='<div class="kv"><b>说明</b>'+esc(detail)+'</div>';
      if(url)html+='<div class="kv"><b>链接</b><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(url)+'</a></div>';
      var retryable=x.status==='failed'||x.status==='manual-required'||x.status==='skipped';
      if(retryable)html+='<div style="margin-top:6px"><button class="btn sm" data-retry="'+esc(p)+'">'+icon('refresh')+'<span class="btn-label">重跑 '+esc(NAMES[p]||p)+'</span></button></div>';
      html+='</div></details>';}
    html+='</div>';$('#result-report').innerHTML=html;$('#result-section').style.display='block';
    $('#btn-export-log').disabled=!runId;
    $$('#result-report button[data-retry]').forEach(function(b){b.onclick=function(){retryPlatforms([b.dataset.retry])};});}

  function cancelPolling(){if(state.pollTimer){clearInterval(state.pollTimer);state.pollTimer=null;}}

  function pollRun(runId){cancelPolling();var tries=0;var active=['planned','rendering','drafted','awaiting_confirm','publishing','verifying'];
    var timer=setInterval(async function(){
      if(state.runId!==runId){clearInterval(timer);if(state.pollTimer===timer)state.pollTimer=null;return;}
      tries++;
      var s;
      try{s=await api('/api/status?runId='+encodeURIComponent(runId));}
      catch(e){if(tries>120){clearInterval(timer);state.pollTimer=null;showError('轮询失败：'+e.message);}return;}
      if(state.runId!==runId||state.pollTimer!==timer){clearInterval(timer);return;}
      if(!s.ok){
        if((s.error||'').indexOf('不存在')>=0&&tries<10)return;
        clearInterval(timer);state.pollTimer=null;showError(s.error||'运行状态读取失败');return;
      }
      var tasks=s.data.tasks||[];state.results={};state.taskDetails={};
      tasks.forEach(function(t){state.results[t.platform]={status:t.status,message:t.error||t.receipt||''};state.taskDetails[t.platform]=t;});
      renderPlatformGrid();renderResultsTable(state.results,runId);
      var pending=tasks.some(function(t){return active.indexOf(t.status)>=0});
      if(!pending||tries>120){clearInterval(timer);state.pollTimer=null;state.confirmed=true;renderStepper();loadRuns();loadPlatforms();loadArticles();
        setActivity(false);notifyRunEnd(state.results);
        log('一键发布已结束：'+runId,'ok');toast('一键发布已结束，请核对每个平台结果','success');}
    },1500);
    state.pollTimer=timer;}

  async function run(dryRun,force){if(!state.current){toast('请先选择文章','warn');return;}
    cancelPolling();
    var btn=force?$('#btn-force'):$('#btn-draft');setBusy(btn,true,force?'重跑中…':'生成中…',force?'强制重跑':'生成草稿');
    log('开始处理（'+(dryRun?'dry-run':'真实')+(force?' · 强制重跑':'')+'）…');
    var r;
    try{r=await api('/api/run',{method:'POST',body:{name:state.current,platforms:ALL,dryRun:dryRun,force:!!force}});}
    catch(e){showError('请求失败：'+e.message);toast('请求失败','error');return;}
    finally{setBusy(btn,false,force?'重跑中…':'生成中…',force?'强制重跑':'生成草稿');}
    if(!r.ok){toast(r.error,'error');log('失败：'+r.error,'err');showError(r.error);return;}
    clearError();
    var d=r.data;state.runId=d.runId;state.results=d.results;state.taskDetails={};state.confirmed=false;
    $('#run-mode').textContent=dryRun?'演练模式':'真实模式';
    $('#btn-force').disabled=false;$('#btn-publish').disabled=false;
    renderPlatformGrid();renderStepper();loadRuns();
    renderResultsTable(d.results,d.runId);
    log((force?'强制重跑完成：':'草稿已生成：')+d.runId,'ok');toast(dryRun?'dry-run 完成，可查看确认单':'草稿已就绪','success');}

  async function retryPlatforms(platforms){if(!state.runId){toast('没有可重跑的运行','warn');return;}
    var btn=$('#btn-retry');setBusy(btn,true,'重跑中…','重跑失败平台');
    log('重跑失败平台：'+platforms.join(', '));
    var r;
    try{r=await api('/api/retry',{method:'POST',body:{runId:state.runId,platforms:platforms}});}
    catch(e){showError('重跑请求失败：'+e.message);toast('重跑失败','error');return;}
    finally{setBusy(btn,false,'重跑中…','重跑失败平台');}
    if(!r.ok){toast(r.error,'error');log('重跑失败：'+r.error,'err');showError(r.error);return;}
    clearError();
    var d=r.data;state.runId=d.runId;state.results=d.results;state.taskDetails={};state.confirmed=false;
    $('#btn-force').disabled=false;$('#btn-publish').disabled=false;
    renderPlatformGrid();renderStepper();loadRuns();
    renderResultsTable(d.results,d.runId);
    notifyRunEnd(d.results);
    log('重跑完成，新运行：'+d.runId,'ok');toast('重跑完成：'+platforms.map(function(p){return NAMES[p]||p}).join('、'),'success');}

  async function publishAll(){if(!state.current){toast('请先选择文章','warn');return;}
    var btn=$('#btn-publish-all');setBusy(btn,true,'发布中…','一键发布');
    log('启动一键发布：真实草稿 + 自动确认');
    var r;
    try{r=await api('/api/publish',{method:'POST',body:{name:state.current,platforms:ALL,force:false}});}
    catch(e){showError('请求失败：'+e.message);toast('请求失败','error');return;}
    finally{setBusy(btn,false,'发布中…','一键发布');}
    if(!r.ok){toast(r.error,'error');log('失败：'+r.error,'err');showError(r.error);return;}
    clearError();state.runId=r.data.runId;state.results={};state.taskDetails={};state.confirmed=false;
    $('#run-mode').textContent='真实一键发布';$('#btn-force').disabled=false;$('#btn-publish').disabled=false;
    setActivity(true,'发布中');
    renderPlatformGrid();renderStepper();loadRuns();
    log('一键发布已启动：'+state.runId,'ok');toast('一键发布已启动，正在轮询平台结果','success');
    pollRun(state.runId);}

  async function runDoctor(){var btn=$('#btn-doctor');setBusy(btn,true,'自检中…','自检');
    var r;
    try{r=await api('/api/doctor',{method:'POST',body:{platforms:ALL}});}
    catch(e){showError('自检请求失败：'+e.message);toast('自检失败','error');return;}
    finally{setBusy(btn,false,'自检中…','自检');}
    if(!r.ok){toast(r.error,'error');showError(r.error);return;}
    var html='<table><tr><th>平台</th><th>鉴权</th><th>命中</th><th>缺失</th><th>恢复动作</th></tr>';
    for(var i=0;i<r.data.length;i++){var d=r.data[i];var matched=Object.keys(d.matched||{}).map(function(k){return k+':'+(d.matched[k]||[]).length}).join('，')||'—';
      html+='<tr><td>'+esc(NAMES[d.platform]||d.platform)+'</td><td><span class="status-tag '+(d.authStatus==='valid'?'ok':'fail')+'"><span class="dot"></span>'+esc(d.authStatus)+'</span></td><td>'+esc(matched)+'</td><td>'+esc((d.missing||[]).join('、')||'—')+'</td><td>'+esc(d.recovery||d.message||'—')+'</td></tr>';}
    html+='</table>';$('#doctor-report').innerHTML=html;$('#doctor-section').style.display='block';
    log('自检完成，共 '+r.data.length+' 个平台','ok');toast('自检完成','success');}

  async function clearCredential(){var platform=$('#cred-clear-platform').value;if(!platform){toast('请选择平台','warn');return;}
    var r=await api('/api/credential',{method:'DELETE',body:{platform:platform}});
    if(!r.ok){toast('清除失败：'+r.error,'error');showError(r.error);return;}
    toast(NAMES[platform]+' 凭据已清除','success');log(NAMES[platform]+' 凭据已清除','ok');await loadPlatforms();}

  function renderRuns(){var runs=state.runs.slice(0,10);
    $('#runs').innerHTML=runs.map(function(x){var dots=(x.platforms||[]).map(function(t){
        return '<span class="rdot '+esc(t.status)+'" title="'+esc(NAMES[t.platform]||t.platform)+' · '+(STATUS_LABEL[t.status]||t.status)+'"></span>'}).join('');
      return '<button class="run-item" data-id="'+esc(x.id)+'"><span class="run-line">'+esc(x.id.replace('run_',''))+'<span class="run-dots">'+dots+'</span></span><small>'+esc(x.status)+(x.dryRun?' · 演练':'')+'</small></button>'}).join('')
      ||'<div class="empty">暂无运行记录</div>';
    $$('#runs .run-item').forEach(function(b){b.onclick=function(){restoreRun(b.dataset.id)};});}

  async function loadRuns(){var r=await api('/api/runs');state.runs=r.data||[];renderRuns();renderStats();}

  async function restoreRun(id){var s=await api('/api/status?runId='+encodeURIComponent(id));if(!s.ok){toast(s.error,'error');showError(s.error);return;}
    cancelPolling();
    state.runId=id;state.results={};state.taskDetails={};state.confirmed=false;
    (s.data.tasks||[]).forEach(function(t){state.results[t.platform]={status:t.status,message:t.error||t.receipt||''};state.taskDetails[t.platform]=t;});
    var dryRun=!!(s.data.run&&s.data.run.dryRun);
    renderPlatformGrid();renderResultsTable(state.results,id);renderStepper();$('#btn-publish').disabled=false;$('#btn-force').disabled=false;
    $('#run-mode').textContent=dryRun?'已恢复演练运行':'已恢复真实运行';
    clearError();log('已恢复运行 '+id,'ok');toast('已恢复运行，可查看结果详情或确认发布','success');closeSide();}

  async function showConfirmSheet(){if(!state.runId){toast('请先生成草稿或从历史恢复运行','warn');return false;}
    var r=await api('/api/preview?runId='+encodeURIComponent(state.runId));
    if(!r.ok){toast(r.error,'error');showError(r.error);return false;}
    clearError();var d=r.data;
    var allIds=d.platforms.map(function(p){return p.id});
    state.confirmPlatforms=allIds.slice();
    var html='<div class="pick-bar"><span>发布平台：</span><label class="pick-row"><input type="checkbox" id="pick-all" checked> 全选</label><span class="num" id="pick-count">已选 '+allIds.length+' / '+allIds.length+'</span></div>';
    html+='<div style="display:flex;flex-direction:column;margin-bottom:12px">';
    for(var i=0;i<d.platforms.length;i++){var p=d.platforms[i];
      html+='<label class="pick-row"><input type="checkbox" class="pick-plat" value="'+esc(p.id)+'" checked> '+esc(NAMES[p.id]||p.id)+' <span class="badge accent">会话自动发表</span></label>';}
    html+='</div>';
    for(var j=0;j<d.platforms.length;j++){var q=d.platforms[j];
      var preview=q.body.length>500?q.body.slice(0,500)+'…（共 '+q.body.length+' 字符）':q.body;
      html+='<div class="sheet-card" data-plat-card="'+esc(q.id)+'"><h4>'+esc(NAMES[q.id]||q.id)+' <span class="badge accent">v'+esc(q.adapterVersion||'?')+'</span></h4>';
      html+='<div class="sheet-kv"><b>标题：</b>'+esc(q.title)+'</div>';
      html+='<div class="sheet-kv"><b>摘要：</b>'+esc(q.summary||'(空)')+'</div>';
      html+='<pre>'+esc(preview)+'</pre></div>';}
    $('#confirm-body').innerHTML=html;
    function syncPicks(){var checked=$$('#confirm-body .pick-plat').filter(function(c){return c.checked}).map(function(c){return c.value});
      state.confirmPlatforms=checked;
      $('#pick-count').textContent='已选 '+checked.length+' / '+allIds.length;
      var go=$('#confirm-go');go.querySelector('.btn-label').textContent='确认发布（'+checked.length+' 个平台）';
      $$('#confirm-body .sheet-card').forEach(function(card){var on=checked.indexOf(card.dataset.platCard)>=0;card.style.opacity=on?'1':'.45';});}
    $$('#confirm-body .pick-plat').forEach(function(c){c.onchange=function(){
      var all=$$('#confirm-body .pick-plat');$('#pick-all').checked=all.every(function(x){return x.checked});syncPicks();};});
    $('#pick-all').onchange=function(){var on=this.checked;$$('#confirm-body .pick-plat').forEach(function(c){c.checked=on});syncPicks();};
    syncPicks();return true;}

  async function doConfirm(live){var btn=$('#confirm-go');setBusy(btn,true,'处理中…','确认继续');
    var r=await api('/api/confirm',{method:'POST',body:{runId:state.runId,platforms:state.confirmPlatforms,dryRun:!live}});
    setBusy(btn,false,'处理中…','确认继续');closeModal();
    if(!r.ok){toast(r.error,'error');showError(r.error);return;}
    clearError();var d=r.data;renderResultsTable(d,state.runId);loadRuns();loadArticles();
    state.confirmed=true;$('#run-mode').textContent=live?'真实确认完成':'演练确认完成';renderStepper();
    log(live?'确认流程完成，请逐平台核对回执':'确认演练完成（状态未改动）',live?'ok':'');
    toast(live?'确认完成：请核对每个平台的真实状态':'演练完成（未真实发表）',live?'success':'warn');}

  async function confirm(){if(!state.runId){toast('请先生成草稿或从历史恢复运行','warn');return;}
    state.confirmLive=!!($('#chk-live')&&$('#chk-live').checked);
    $('#confirm-mode').textContent=state.confirmLive?'真实模式：将调用平台接口发表':'演练模式：不改动任何状态';
    if(await showConfirmSheet())openModal();}

  $('#btn-new').onclick=function(){var name='new-'+Date.now()+'.md';var content='---\\ntitle: 新文章\\ntags: []\\n---\\n\\n开始写作…\\n';
    api('/api/article',{method:'POST',body:{name:name,content:content}}).then(function(r){if(!r.ok){toast(r.error,'error');return;}closeSide();loadArticles().then(function(){selectArticle(name)});log('已新建 '+name,'ok')});};
  $('#btn-save').onclick=function(){if(!state.current){toast('请先选择文章','warn');return;}
    var btn=$('#btn-save');setBusy(btn,true,'保存中…','保存');
    api('/api/article',{method:'POST',body:{name:state.current,content:$('#editor').value}})
      .then(function(r){if(r.ok){state.savedContent=$('#editor').value;updateEditorMeta();toast('已保存','success');log('已保存 '+state.current,'ok');clearError();
        try{localStorage.removeItem(draftKey(state.current));}catch(e){}
        loadArticles();}else{showError(r.error);toast('保存失败','error');}})
      .catch(function(e){showError('保存失败：'+e.message);toast('保存失败','error');})
      .finally(function(){setBusy(btn,false,'保存中…','保存');});};
  $('#article-search').addEventListener('input',function(){state.articleFilter=this.value;renderArticles();});
  $('#btn-validate').onclick=validate;
  $('#btn-doctor').onclick=runDoctor;
  $('#btn-publish-all').onclick=publishAll;
  $('#btn-draft').onclick=function(){run(!($('#chk-live')&&$('#chk-live').checked),false)};
  $('#btn-force').onclick=function(){run(false,true)};
  $('#btn-publish').onclick=confirm;
  $('#btn-retry').onclick=function(){retryPlatforms([])};
  $('#cred-clear').onclick=clearCredential;
  $('#confirm-cancel').onclick=closeModal;
  $('#confirm-close').onclick=closeModal;
  $('#confirm-modal').onclick=function(e){if(e.target===$('#confirm-modal'))closeModal()};
  $('#confirm-go').onclick=function(){
    if(!state.confirmPlatforms.length){toast('请至少勾选一个平台','warn');return;}
    doConfirm(state.confirmLive)};
  $('#err-close').onclick=clearError;
  $('#btn-menu').onclick=openSide;
  $('#btn-close-side').onclick=closeSide;
  $('#side-backdrop').onclick=closeSide;
  $('#chk-live').onchange=function(){var on=this.checked;$('#live-toggle').classList.toggle('on',on);$('#mode-label').textContent=on?'真实模式':'演练模式';
    if(!state.confirmed)$('#run-mode').textContent=on?'真实模式':'演练模式';
    log(on?'已切换到真实模式：确认时会调用平台自动发表':'已切换到演练模式：不改动任何平台状态',on?'err':'ok');};
  $('#editor').addEventListener('input',function(){updateEditorMeta();queueAutosave();queuePreview();});
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'){if($('#confirm-modal').classList.contains('show'))closeModal();else closeSide();}
    if((e.metaKey||e.ctrlKey)&&e.key&&e.key.toLowerCase()==='s'){e.preventDefault();$('#btn-save').click();}
    if(e.key==='/'&&!/input|textarea|select/i.test((document.activeElement||{}).tagName||'')){e.preventDefault();$('#article-search').focus();}
    if(e.key==='Tab'&&$('#confirm-modal').classList.contains('show')){
      var f=$$('#confirm-modal button:not([disabled]),#confirm-modal input,#confirm-modal textarea,#confirm-modal [tabindex]:not([tabindex="-1"])');
      if(!f.length)return;var first=f[0],last=f[f.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    }
  });

  updateEditorMeta();renderStepper();
  loadArticles();loadPlatforms();loadRuns();
})();
</script>
</body>
</html>`;
}
