/** 本机 Web 单页 HTML（内联 CSS/JS，无外部依赖） */
export function renderPage(csrfToken = ''): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="csrf-token" content="${csrfToken}">
<title>mdpub · 本机发布台</title>
<style>
:root{
  --bg:#f5f6f8;--surface:#fff;--surface-2:#fafbfc;--surface-3:#f2f4f7;
  --border:#e4e7ec;--border-2:#d7dce3;
  --text:#1b1f27;--text-2:#56606f;--text-3:#8992a0;
  --brand:#4f46e5;--brand-soft:#eef0ff;--brand-border:#c7c9f7;
  --success:#067647;--success-soft:#ecfdf3;--success-border:#abefc6;
  --warn:#b54708;--warn-soft:#fffaeb;--warn-border:#fedf89;
  --danger:#d92d20;--danger-soft:#fef3f2;--danger-border:#fecdca;
  --mono:ui-monospace,"JetBrains Mono",Menlo,Consolas,monospace;
  --sans:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  --r:10px;--shadow:0 1px 3px rgba(16,24,40,.06);
}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:var(--sans);font-size:14px;line-height:1.6}
.topbar{height:56px;background:var(--surface);border-bottom:1px solid var(--border);display:flex;align-items:center;gap:12px;padding:0 24px;position:sticky;top:0;z-index:10}
.logo{width:28px;height:28px;border-radius:8px;background:var(--brand);color:#fff;font:700 12px/28px var(--mono);text-align:center}
.brand{font:600 15px var(--mono)}.sub{color:var(--text-3);font-size:12px;border-left:1px solid var(--border);padding-left:12px}
.local{margin-left:auto;display:inline-flex;align-items:center;gap:6px;color:var(--success);background:var(--success-soft);border:1px solid var(--success-border);padding:3px 10px;border-radius:20px;font-size:11px;font-weight:600}
.layout{display:grid;grid-template-columns:260px 1fr;gap:20px;max-width:1280px;margin:20px auto;padding:0 24px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--r);box-shadow:var(--shadow)}
.side{padding:16px}.side h3{margin:0 0 12px;font-size:11px;color:var(--text-3);letter-spacing:.6px;text-transform:uppercase}
.article-item{display:block;width:100%;text-align:left;border:1px solid var(--border);background:var(--surface);border-radius:8px;padding:9px 11px;margin-bottom:8px;cursor:pointer;font-size:12.5px;transition:all .12s}
.article-item:hover{border-color:var(--brand)}.article-item.active{border-color:var(--brand);background:var(--brand-soft);font-weight:600;color:var(--brand)}
.article-item small{display:block;color:var(--text-3);font:10px var(--mono);margin-top:3px}
.main{padding:20px;min-height:600px}.title-row{display:flex;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap}
.title-row h2{margin:0;font-size:18px}.badge{font:11px var(--mono);padding:3px 8px;border-radius:6px;background:var(--surface-3);border:1px solid var(--border);color:var(--text-2)}
.toolbar{display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap}
button{font-family:inherit;cursor:pointer;font-size:12.5px;border-radius:7px;padding:8px 13px;border:1px solid var(--border-2);background:var(--surface);color:var(--text-2);font-weight:500}
button:hover{border-color:var(--brand);color:var(--brand)}button:disabled{opacity:.5;cursor:not-allowed}
button.primary{background:var(--brand);border-color:var(--brand);color:#fff}button.primary:hover{background:#4338ca;color:#fff}
button.danger{background:var(--danger);border-color:var(--danger);color:#fff}button.danger:hover{background:#b42318;color:#fff}
textarea{width:100%;min-height:340px;border:1px solid var(--border);border-radius:8px;padding:14px;font:12.5px/1.7 var(--mono);resize:vertical;background:var(--surface-2);color:var(--text)}
.section{margin-top:20px}.section h3{margin:0 0 10px;font-size:12px;color:var(--text-2);font-weight:600}
.platform-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}
.pcard{border:1px solid var(--border);border-radius:8px;padding:10px 12px;background:var(--surface-2)}
.pcard .name{font-size:12.5px;font-weight:600;margin-bottom:6px}
.pcard .st{font-size:11px;display:inline-flex;align-items:center;gap:5px;color:var(--text-3)}
.dot{width:7px;height:7px;border-radius:50%;background:currentColor;display:inline-block}
.st.ok{color:var(--success)}.st.warn{color:var(--warn)}.st.off{color:var(--text-3)}
.pcard .cap{font:10px var(--mono);color:var(--text-3);margin-top:6px}
.event-log{margin-top:16px;max-height:180px;overflow:auto;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;padding:10px 12px;font:11px/1.8 var(--mono);color:var(--text-2)}
.event-log div{border-bottom:1px dashed var(--border);padding:2px 0}.event-log div:last-child{border:0}
.status-tag{display:inline-block;padding:2px 8px;border-radius:5px;font:10px var(--mono)}
.status-tag.ok{background:var(--success-soft);color:var(--success)}.status-tag.warn{background:var(--warn-soft);color:var(--warn)}.status-tag.fail{background:var(--danger-soft);color:var(--danger)}
.report{margin-top:16px}.report table{width:100%;border-collapse:collapse;font-size:12px}.report th,.report td{border:1px solid var(--border);padding:7px 10px;text-align:left}.report th{background:var(--surface-3);color:var(--text-2);font-weight:600}
.toast{position:fixed;top:70px;left:50%;transform:translateX(-50%) translateY(-10px);background:#1b1f27;color:#fff;border-radius:8px;padding:9px 16px;font-size:12.5px;z-index:50;opacity:0;pointer-events:none;transition:all .2s}.toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
.cred-box{margin-top:18px;border-top:1px solid var(--border);padding-top:12px}
.cred-row{display:flex;align-items:center;justify-content:space-between;font-size:12px;padding:4px 0}
.cred-row a{color:var(--brand);cursor:pointer;font-size:11px;text-decoration:none}
.cred-form{margin-top:8px;display:none;flex-direction:column;gap:7px}
.cred-form.open{display:flex}
.cred-form label{font-size:11px;color:var(--text-2);display:block;margin-bottom:2px}
.cred-form input{width:100%;border:1px solid var(--border);border-radius:6px;padding:6px 8px;font:12px var(--mono);background:var(--surface-2);color:var(--text)}
.cred-form .hint{font-size:10.5px;color:var(--text-3);line-height:1.5}
.cred-form .actions{display:flex;gap:8px;margin-top:2px}
.run-item{display:block;width:100%;text-align:left;border:1px solid var(--border);background:var(--surface);border-radius:7px;padding:6px 9px;margin-bottom:5px;cursor:pointer;font:11px var(--mono);color:var(--text-2)}
.run-item:hover{border-color:var(--brand);color:var(--brand)}.run-item small{float:right;color:var(--text-3)}
.modal{display:none;position:fixed;inset:0;background:rgba(16,24,40,.45);z-index:60;align-items:center;justify-content:center;padding:20px}
.modal-box{background:var(--surface);border-radius:12px;max-width:860px;width:100%;max-height:82vh;overflow:auto;box-shadow:0 20px 60px rgba(16,24,40,.25)}
.modal-head{display:flex;align-items:center;gap:10px;padding:16px 20px;border-bottom:1px solid var(--border)}
.modal-head h3{margin:0;font-size:15px}.modal-body{padding:16px 20px}.modal-foot{display:flex;justify-content:flex-end;gap:8px;padding:14px 20px;border-top:1px solid var(--border)}
.sheet-card{border:1px solid var(--border);border-radius:8px;padding:12px;margin-bottom:12px;background:var(--surface-2)}
.sheet-card h4{margin:0 0 6px;font-size:13px}.sheet-card pre{white-space:pre-wrap;word-break:break-word;max-height:140px;overflow:auto;background:var(--surface);border:1px solid var(--border);border-radius:6px;padding:8px;font:11px/1.6 var(--mono);color:var(--text-2)}
.err-box{margin-top:10px;padding:8px 10px;border-radius:7px;background:var(--danger-soft);border:1px solid var(--danger-border);color:var(--danger);font-size:12px;display:none}
.link-btn{background:none;border:none;color:var(--brand);padding:0;font-size:11px;cursor:pointer;text-decoration:underline;font-family:inherit}
button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
@media(max-width:900px){.layout{grid-template-columns:1fr}.platform-grid{grid-template-columns:repeat(2,1fr)}}
</style>
</head>
<body>
<div class="topbar">
  <div class="logo">md</div><span class="brand">mdpub</span><span class="sub">本机发布台</span>
  <span class="local">● 仅本机 · 127.0.0.1 · 无云端</span>
</div>
<div class="layout">
  <aside class="card side">
    <h3>文章</h3>
    <div id="articles">加载中…</div>
    <h3 style="margin-top:20px">平台</h3>
    <div id="platforms"></div>
    <div class="cred-box">
      <h3>平台登录</h3>
      <div id="cred-list"></div>
      <div class="cred-form" id="cred-form"></div>
    </div>
    <div class="cred-box">
      <h3>运行历史</h3>
      <div id="runs">加载中…</div>
    </div>
  </aside>
  <main class="card main">
    <div class="title-row">
      <h2 id="doc-title">选择一篇文章</h2>
      <span class="badge" id="doc-badge"></span>
    </div>
    <div class="toolbar">
      <button id="btn-new">新建文章</button>
      <button id="btn-save">保存</button>
      <button id="btn-validate">校验</button>
      <button class="primary" id="btn-draft">生成草稿</button>
      <button class="danger" id="btn-publish" disabled>确认发布</button>
      <label style="display:inline-flex;align-items:center;gap:5px;font:11px var(--mono);color:var(--text-2);margin-left:6px;cursor:pointer" title="勾选后才会真正调用平台接口；默认全程演练，不改动任何平台状态">
        <input type="checkbox" id="chk-live"> 真实模式
      </label>
    </div>
    <textarea id="editor" placeholder="选择左侧文章，或点「新建文章」开始写 Markdown…"></textarea>
    <div class="section">
      <h3>平台状态</h3>
      <div class="platform-grid" id="platform-grid"></div>
    </div>
    <div class="section" id="validation-section" style="display:none">
      <h3>校验结果</h3><div class="report" id="validation-report"></div>
    </div>
    <div class="section" id="result-section" style="display:none">
      <h3>运行结果</h3><div class="report" id="result-report"></div>
    </div>
    <div class="event-log" id="log"><div>就绪 · 所有操作仅在本机执行</div></div>
    <div class="err-box" id="err-box" role="alert"></div>
  </main>
</div>
<div class="modal" id="confirm-modal" role="dialog" aria-modal="true" aria-label="确认单">
  <div class="modal-box">
    <div class="modal-head"><h3>确认单 · 发表前核对</h3><span class="badge" id="confirm-mode"></span></div>
    <div class="modal-body" id="confirm-body"></div>
    <div class="modal-foot"><button id="confirm-cancel">取消</button><button class="primary" id="confirm-go">确认继续</button></div>
  </div>
</div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script>
(function(){
  var $=function(s){return document.querySelector(s)};
  var state={articles:[],current:null,platforms:[],runId:null,results:{},selected:[],loginJobs:{},runs:[],confirmLive:false};
  var ALL=['cnblogs','juejin','csdn','zhihu','wechat'];
  var NAMES={cnblogs:'博客园',juejin:'稀土掘金',csdn:'CSDN',zhihu:'知乎',wechat:'公众号'};

  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  function log(msg){var el=$('#log');el.insertAdjacentHTML('afterbegin','<div>'+esc(new Date().toLocaleTimeString())+' · '+esc(msg)+'</div>');}
  function showError(msg){var b=$('#err-box');b.textContent=msg;b.style.display='block';b.scrollIntoView({block:'nearest'});}
  function clearError(){$('#err-box').style.display='none';$('#err-box').textContent='';}
  function toast(msg){var t=$('#toast');t.textContent=msg;t.classList.add('show');setTimeout(function(){t.classList.remove('show')},2500);}
  async function api(path,opts){opts=opts||{};var headers={};var meta=document.querySelector('meta[name="csrf-token"]');
    if(meta)headers['X-MDPUB-Token']=meta.getAttribute('content');
    if(opts.body){opts.body=JSON.stringify(opts.body);headers['Content-Type']='application/json';}
    opts.headers=Object.assign(headers,opts.headers||{});var r=await fetch(path,opts);return r.json();}

  async function loadArticles(){var r=await api('/api/articles');state.articles=r.data||[];
    $('#articles').innerHTML=state.articles.map(function(a){return '<button class="article-item" data-name="'+a.name+'">'+a.name+'<small>'+new Date(a.modifiedAt).toLocaleDateString()+'</small></button>'}).join('')||'<div style="color:var(--text-3);font-size:12px">暂无文章</div>';
    document.querySelectorAll('.article-item').forEach(function(b){b.onclick=function(){selectArticle(b.dataset.name)};});
    if(state.articles.length)await selectArticle(state.articles[0].name);}

  async function loadPlatforms(){var r=await api('/api/platforms');state.platforms=r.data||[];
    $('#platforms').innerHTML=state.platforms.map(function(p){var icon=p.hasCredential?'●':'○';var color=p.hasCredential?'var(--success)':'var(--text-3)';
      return '<div style="font-size:12px;padding:4px 0;color:'+color+'">'+icon+' '+NAMES[p.id]+(p.implemented?'':' <span style="color:var(--text-3);font-size:10px">未实现</span>')+'</div>'}).join('');
    renderPlatformGrid();renderCredList();}

  function renderPlatformGrid(){var implemented=state.platforms.filter(function(p){return p.implemented});
    $('#platform-grid').innerHTML=implemented.map(function(p){var st=state.results[p.id];var cls=!st?'off':(st.status==='failed'?'warn':'ok');var label=!st?'待处理':st.status;
      var cred=p.hasCredential?'':' <span style="color:var(--danger)">· 未配凭据</span>';
      return '<div class="pcard"><div class="name">'+NAMES[p.id]+'</div><span class="st '+cls+'"><span class="dot"></span>'+label+'</span><div class="cap">v'+(p.version||'?')+cred+'</div></div>'}).join('');}

  // 与适配器实际读取的字段保持一致；浏览器平台统一用 storageState
  var CRED_FIELDS={
    cnblogs:[['blogName','博客名'],['username','MetaWeblog 登录名'],['token','访问令牌']],
    juejin:[['storageState','会话凭据 JSON（storageState）']],
    csdn:[['storageState','会话凭据 JSON（storageState）']],
    zhihu:[['storageState','会话凭据 JSON（storageState）']],
    wechat:[['storageState','会话凭据 JSON（storageState）']]
  };
  var CRED_HINTS={
    cnblogs:'在博客园后台「设置 → MetaWeblog 访问令牌」生成 token；登录名填博客园账号。三项必填。',
    wechat:'公众号凭据仅用于本地草稿流程，发表仍需在本机手动确认。'
  };

  function renderCredList(){var impl=state.platforms.filter(function(p){return p.implemented});
    $('#cred-list').innerHTML=impl.map(function(p){
      var st=state.loginJobs[p.id];var busy=st&&(st.state==='starting'||st.state==='waiting');
      var tag=p.hasCredential?'<span style="color:var(--success)">● 已连接</span>':'<span style="color:var(--text-3)">○ 未连接</span>';
      if(busy)tag='<span style="color:var(--brand)">◌ 登录中…</span>';
      var link=busy?'<span style="color:var(--text-3);font-size:11px">处理中</span>':'<button class="link-btn" data-plat="'+p.id+'" aria-label="连接 '+esc(NAMES[p.id])+'">'+(p.hasCredential?'重新连接':'连接 ›')+'</button>';
      return '<div class="cred-row"><span>'+NAMES[p.id]+' '+tag+'</span>'+link+'</div>'
    }).join('')||'<div style="color:var(--text-3);font-size:12px">暂无已实现平台</div>';
    document.querySelectorAll('#cred-list button[data-plat]').forEach(function(b){b.onclick=function(){startLogin(b.dataset.plat)};});
    // 手动填写兜底入口
    var manual=document.createElement('div');manual.style.cssText='margin-top:8px;font-size:10.5px;color:var(--text-3)';
    manual.innerHTML='连接失败？<button class="link-btn" id="manual-link">手动填凭据 ›</button>';
    $('#cred-list').appendChild(manual);
    $('#manual-link').onclick=function(){openCredForm(impl.length?impl[0].id:'cnblogs')};}

  function startLogin(platform){var form=$('#cred-form');form.classList.remove('open');
    toast('正在打开浏览器，请在弹出窗口中登录');
    log('启动 '+NAMES[platform]+' 浏览器登录引导');
    api('/api/login/start',{method:'POST',body:{platform:platform}}).then(function(r){
      if(!r.ok){toast(r.error);log('启动失败：'+r.error);return;}
      pollLogin(platform);
    });}

  function pollLogin(platform){var timer=setInterval(async function(){
    var r=await api('/api/login/status?platform='+encodeURIComponent(platform));
    if(!r.ok){clearInterval(timer);return;}
    var s=r.data;state.loginJobs[platform]=s;renderCredList();
    if(s.state==='starting'||s.state==='waiting')return;
    clearInterval(timer);
    if(s.state==='success'){toast(NAMES[platform]+' 已连接');log(NAMES[platform]+' 凭据已保存');}
    else if(s.state==='cancelled'){log(s.message);toast('已取消登录');}
    else{toast('登录未完成：'+s.message);log('登录失败：'+s.message);if(s.detail)log(s.detail);}
    loadPlatforms();
  },2000);}

  function openCredForm(platform){var fields=CRED_FIELDS[platform]||[];var form=$('#cred-form');
    var hint=CRED_HINTS[platform]||'凭据经加密后仅保存在本机，不会上传。';
    var html='<div style="font-size:11.5px;font-weight:600;color:var(--text-2)">配置 '+NAMES[platform]+' 凭据</div>';
    html+='<div class="hint">'+hint+'</div>';
    for(var i=0;i<fields.length;i++){var key=fields[i][0];var label=fields[i][1];
      html+='<div><label>'+esc(label)+'</label>';
      if(key==='storageState')html+='<textarea data-key="storageState" rows="4" placeholder=\'{"cookies":[],"origins":[]}\' style="min-height:80px;font:11px var(--mono)"></textarea>';
      else html+='<input data-key="'+key+'" type="'+(key==='token'?'password':'text')+'" placeholder="'+esc(label)+'" autocomplete="off">';
      html+='</div>';}
    html+='<div class="actions"><button class="primary" id="cred-save">保存</button><button id="cred-cancel">取消</button></div>';
    form.innerHTML=html;form.classList.add('open');
    $('#cred-save').onclick=function(){saveCred(platform)};
    $('#cred-cancel').onclick=function(){form.classList.remove('open')};}

  async function saveCred(platform){var form=$('#cred-form');var values={};var empty=false;
    form.querySelectorAll('input[data-key],textarea[data-key]').forEach(function(inp){var v=inp.value.trim();if(!v)empty=true;values[inp.dataset.key]=v;});
    if(empty){toast('请填全所有字段');return;}
    var r=await api('/api/credential',{method:'POST',body:{platform:platform,values:values}});
    if(!r.ok){toast('保存失败：'+r.error);showError(r.error);return;}
    toast(NAMES[platform]+' 凭据已加密保存');log(NAMES[platform]+' 凭据已更新');
    form.classList.remove('open');await loadPlatforms();}

  async function selectArticle(name){var r=await api('/api/article?name='+encodeURIComponent(name));if(!r.ok){toast(r.error);return;}
    state.current=name;$('#editor').value=r.data.content;$('#doc-title').textContent=name;
    $('#doc-badge').textContent=Math.round(r.data.content.length/1024*10)/10+' KB';
    document.querySelectorAll('.article-item').forEach(function(b){b.classList.toggle('active',b.dataset.name===name)});
    log('已载入 '+name);}

  async function validate(){if(!state.current){toast('请先选择文章');return;}
    var btn=$('#btn-validate');btn.disabled=true;btn.textContent='校验中…';btn.setAttribute('aria-busy','true');
    var r;
    try{r=await api('/api/validate',{method:'POST',body:{name:state.current,platforms:ALL}});}
    catch(e){showError('请求失败：'+e.message);return;}
    finally{btn.disabled=false;btn.textContent='校验';btn.removeAttribute('aria-busy');}
    if(!r.ok){toast(r.error);showError(r.error);return;}
    var d=r.data;var html='<p><b>'+d.title+'</b> · '+d.tags.join(' / ')+'</p>';
    for(var w of d.warnings)html+='<p style="color:var(--warn)">⚠ '+w+'</p>';
    html+='<table><tr><th>平台</th><th>结果</th></tr>';
    for(var p of ALL){var v=d.validations[p];if(!v)continue;var ok=v.errors.length===0;
      html+='<tr><td>'+NAMES[p]+'</td><td>'+(ok?'<span class="status-tag ok">通过</span>':'<span class="status-tag fail">'+v.errors.join(';')+'</span>')+'</td></tr>';}
    html+='</table>';$('#validation-report').innerHTML=html;$('#validation-section').style.display='block';log('校验完成');}

  async function run(dryRun){if(!state.current){toast('请先选择文章');return;}
    var btn=$('#btn-draft');btn.disabled=true;btn.textContent='生成中…';btn.setAttribute('aria-busy','true');
    log('开始处理（'+(dryRun?'dry-run':'真实')+'）…');
    var r;
    try{r=await api('/api/run',{method:'POST',body:{name:state.current,platforms:ALL,dryRun:dryRun}});}
    catch(e){showError('请求失败：'+e.message);toast('请求失败');return;}
    finally{btn.disabled=false;btn.textContent='生成草稿';btn.removeAttribute('aria-busy');}
    if(!r.ok){toast(r.error);log('失败：'+r.error);showError(r.error);return;}
    clearError();
    var d=r.data;state.runId=d.runId;state.results=d.results;renderPlatformGrid();loadRuns();
    var html='<p>运行 ID：<code>'+d.runId+'</code></p><table><tr><th>平台</th><th>状态</th><th>说明</th></tr>';
    for(var p of Object.keys(d.results)){var x=d.results[p];var cls=x.status==='failed'?'fail':(x.status==='skipped'?'warn':'ok');
      html+='<tr><td>'+NAMES[p]+'</td><td><span class="status-tag '+cls+'">'+x.status+'</span></td><td>'+(x.message||'')+'</td></tr>';}
    html+='</table>';$('#result-report').innerHTML=html;$('#result-section').style.display='block';
    $('#btn-publish').disabled=false;log('草稿已生成：'+d.runId);toast(dryRun?'dry-run 完成，可查看确认单':'草稿已就绪');}

  async function loadRuns(){var r=await api('/api/runs');state.runs=r.data||[];
    $('#runs').innerHTML=state.runs.slice(0,10).map(function(x){return '<button class="run-item" data-id="'+esc(x.id)+'">'+esc(x.id.replace('run_',''))+'<small>'+esc(x.status)+'</small></button>'}).join('')||'<div style="color:var(--text-3);font-size:11px">暂无运行记录</div>';
    document.querySelectorAll('.run-item').forEach(function(b){b.onclick=function(){restoreRun(b.dataset.id)}});}

  async function restoreRun(id){var s=await api('/api/status?runId='+encodeURIComponent(id));if(!s.ok){toast(s.error);showError(s.error);return;}
    state.runId=id;state.results={};
    (s.data.tasks||[]).forEach(function(t){state.results[t.platform]={status:t.status,message:t.error||t.receipt||''}});
    renderPlatformGrid();$('#btn-publish').disabled=false;$('#result-section').style.display='none';
    clearError();log('已恢复运行 '+id);toast('已恢复运行，可查看确认单或确认发布');}

  async function showConfirmSheet(){if(!state.runId){toast('请先生成草稿或从历史恢复运行');return false;}
    var r=await api('/api/preview?runId='+encodeURIComponent(state.runId));
    if(!r.ok){toast(r.error);showError(r.error);return false;}
    clearError();var d=r.data;var html='<p>运行 <code>'+esc(d.runId)+'</code> · '+d.platforms.length+' 个平台 · 源文件 '+esc(d.articlePath)+'</p>';
    for(var i=0;i<d.platforms.length;i++){var p=d.platforms[i];var auto=p.id==='cnblogs';
      var preview=p.body.length>500?p.body.slice(0,500)+'…（共 '+p.body.length+' 字符）':p.body;
      html+='<div class="sheet-card"><h4>'+esc(NAMES[p.id]||p.id)+' <span class="badge">'+(auto?'真实发表':'仅草稿 · 人工发表')+'</span></h4>';
      html+='<div style="font-size:12px;margin-bottom:4px"><b>标题：</b>'+esc(p.title)+'</div>';
      html+='<div style="font-size:12px;margin-bottom:6px"><b>摘要：</b>'+esc(p.summary||'(空)')+'</div>';
      html+='<pre>'+esc(preview)+'</pre></div>';}
    $('#confirm-body').innerHTML=html;$('#confirm-modal').style.display='flex';return true;}

  async function doConfirm(live){var btn=$('#confirm-go');btn.disabled=true;btn.textContent='处理中…';
    var r=await api('/api/confirm',{method:'POST',body:{runId:state.runId,platforms:ALL,dryRun:!live}});
    btn.disabled=false;btn.textContent='确认继续';$('#confirm-modal').style.display='none';
    if(!r.ok){toast(r.error);showError(r.error);return;}
    clearError();var d=r.data;var html='<table><tr><th>平台</th><th>状态</th><th>说明</th></tr>';
    for(var p of Object.keys(d)){var x=d[p];html+='<tr><td>'+esc(NAMES[p]||p)+'</td><td>'+esc(x.status)+'</td><td>'+esc(x.message||'')+'</td></tr>';}
    html+='</table>';$('#result-report').innerHTML=html;$('#result-section').style.display='block';loadRuns();
    log(live?'发表流程完成（博客园真实发表，其余平台为草稿待人工）':'确认演练完成（状态未改动）');toast(live?'流程完成：草稿型平台需人工发表':'演练完成（未真实发表）');}

  async function confirm(){if(!state.runId){toast('请先生成草稿或从历史恢复运行');return;}
    state.confirmLive=!!($('#chk-live')&&$('#chk-live').checked);
    $('#confirm-mode').textContent=state.confirmLive?'真实模式：仅博客园真实发表':'演练模式：不改动任何状态';
    await showConfirmSheet();}

  $('#btn-new').onclick=function(){var name='new-'+Date.now()+'.md';var content='---\\ntitle: 新文章\\ntags: []\\n---\\n\\n开始写作…\\n';
    api('/api/article',{method:'POST',body:{name:name,content:content}}).then(function(){loadArticles();selectArticle(name);log('已新建 '+name)});};
  $('#btn-save').onclick=function(){if(!state.current){toast('请先选择文章');return;}
    var btn=$('#btn-save');btn.disabled=true;btn.textContent='保存中…';btn.setAttribute('aria-busy','true');
    api('/api/article',{method:'POST',body:{name:state.current,content:$('#editor').value}})
      .then(function(r){if(r.ok){toast('已保存');log('已保存 '+state.current);clearError();}else{showError(r.error);}})
      .catch(function(e){showError('保存失败：'+e.message);})
      .finally(function(){btn.disabled=false;btn.textContent='保存';btn.removeAttribute('aria-busy');});};
  $('#btn-validate').onclick=validate;
  $('#btn-draft').onclick=function(){run(!($('#chk-live')&&$('#chk-live').checked))};
  $('#btn-publish').onclick=confirm;
  $('#confirm-cancel').onclick=function(){$('#confirm-modal').style.display='none'};
  $('#confirm-go').onclick=function(){doConfirm(state.confirmLive)};
  $('#confirm-modal').onclick=function(e){if(e.target===$('#confirm-modal'))$('#confirm-modal').style.display='none'};

  loadArticles();loadPlatforms();loadRuns();
})();
</script>
</body>
</html>`;
}
