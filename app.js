// app.js – Poets & Poems Interactive Dashboard (Emerald Dark theme)
// ---------------------------------------------------------------
// This script powers the SPA defined in index.html. It loads the data files,
// computes KPIs, renders charts with Chart.js, handles pagination, search,
// tab navigation, bookmarks and hides the loading overlay when ready.
// ---------------------------------------------------------------

(() => {
  // -------------------------------------------------------------------
  // Configuration
  // -------------------------------------------------------------------
  const CONFIG = {
    poetsUrl: "./poets.json",
    poemsUrl: "./poems.json",
    pageSize: 50,
    debounceDelay: 300,
    chartColors: ["#4caf50", "#81c784", "#c8e6c9", "#388e3c", "#2e7d32"],
  };

  // -------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------
  const state = {
    poets: [],
    poems: [],
    filteredPoets: [],
    filteredPoems: [],
    currentPoetPage: 1,
    currentPoemPage: 1,
    bookmarkIds: new Set(),
  };

  // -------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const debounce = (fn, d) => { let t; return (...a)=>{clearTimeout(t);t=setTimeout(()=>fn.apply(this,a),d)}; };
  const fmt = (n)=>new Intl.NumberFormat("ar-EG").format(n);

  // -------------------------------------------------------------------
  // Data loading
  // -------------------------------------------------------------------
  async function loadData(){
    const [pr,prm] = await Promise.all([fetch(CONFIG.poetsUrl),fetch(CONFIG.poemsUrl)]);
    if(!pr.ok||!prm.ok) throw new Error('Failed to fetch');
    const [poets,poems] = await Promise.all([pr.json(),prm.json()]);
    state.poets=poets; state.poems=poems;
    state.filteredPoets=poets; state.filteredPoems=poems;
  }

  // -------------------------------------------------------------------
  // KPI update
  // -------------------------------------------------------------------
  function updateKPIs(){
    const poetCount = state.filteredPoets.length;
    const poemCount = state.filteredPoems.length;
    const verseCount = state.filteredPoems.reduce((s,p)=>s+ (Array.isArray(p.verses)?p.verses.length:(typeof p.text==='string'?p.text.split(/\r?\n/).length:0)),0);
    const viewCount = state.filteredPoems.reduce((s,p)=>s+(p.views||0),0);
    $('#kpi-val-poets').textContent=fmt(poetCount);
    $('#kpi-val-poems').textContent=fmt(poemCount);
    $('#kpi-val-verses').textContent=fmt(verseCount);
    $('#kpi-val-views').textContent=fmt(viewCount);
  }

  // -------------------------------------------------------------------
  // Charts (Chart.js)
  // -------------------------------------------------------------------
  let charts={};
  function drawCharts(){
    // Countries
    const country={};
    state.filteredPoets.forEach(p=>{const c=p.country||'غير محدد';country[c]=(country[c]||0)+1});
    const cLabels=Object.keys(country), cData=Object.values(country);
    charts.countries=new Chart($('#chart-countries'),{type:'pie',data:{labels:cLabels,datasets:[{data:cData,backgroundColor:CONFIG.chartColors}]},options:{responsive:true}});
    // Types
    const type={};
    state.filteredPoems.forEach(p=>{const t=p.type||'غير معروف';type[t]=(type[t]||0)+1});
    const tLabels=Object.keys(type), tData=Object.values(type);
    charts.types=new Chart($('#chart-poem-types'),{type:'doughnut',data:{labels:tLabels,datasets:[{data:tData,backgroundColor:CONFIG.chartColors}]},options:{responsive:true}});
    // Rhyme
    const rhyme={};
    state.filteredPoems.forEach(p=>{const r=p.rhymeLetter||'-';rhyme[r]=(rhyme[r]||0)+1});
    const rLabels=Object.keys(rhyme), rData=Object.values(rhyme);
    charts.rhyme=new Chart($('#chart-rhyme-letters'),{type:'bar',data:{labels:rLabels,datasets:[{label:'حروف القافية',data:rData,backgroundColor:CONFIG.chartColors}]},options:{responsive:true,scales:{y:{beginAtZero:true}}}});
    // Eras
    const era={};
    state.filteredPoets.forEach(p=>{const e=p.era||'غير معروف';era[e]=(era[e]||0)+1});
    const eLabels=Object.keys(era).sort(), eData=eLabels.map(l=>era[l]);
    charts.eras=new Chart($('#chart-eras'),{type:'line',data:{labels:eLabels,datasets:[{label:'الشعراء حسب العصر',data:eData,borderColor:'#4caf50',fill:false}]},options:{responsive:true}});
    // Views per poet (top 10)
    const views={};
    state.filteredPoems.forEach(p=>{if(p.poetId){views[p.poetId]=(views[p.poetId]||0)+(p.views||0)}});
    const topIds=Object.entries(views).sort((a,b)=>b[1]-a[1]).slice(0,10).map(v=>v[0]);
    const vLabels=topIds.map(id=>{const po=state.filteredPoets.find(p=>p.id===id);return po?po.name:id;});
    const vData=topIds.map(id=>views[id]);
    if($('#chart-views')){
      charts.views=new Chart($('#chart-views'),{type:'bar',data:{labels:vLabels,datasets:[{label:'أكثر المشاهدات',data:vData,backgroundColor:'#81c784'}]},options:{responsive:true}});
    }
  }

  // -------------------------------------------------------------------
  // Pagination rendering
  // -------------------------------------------------------------------
  function renderPoets(page=1){
    const start=(page-1)*CONFIG.pageSize, end=start+CONFIG.pageSize;
    const slice=state.filteredPoets.slice(start,end);
    const cont=$('#poet-cards');
    if(!cont) return;
    cont.innerHTML=slice.map(p=>`<div class="card poet-card"><h3>${p.name}</h3><p>${p.country||''} • ${p.era||''}</p></div>`).join('');
    $('#poet-pagination').textContent=`صفحة ${page}/${Math.ceil(state.filteredPoets.length/CONFIG.pageSize)}`;
    state.currentPoetPage=page;
  }
  function renderPoems(page=1){
    const start=(page-1)*CONFIG.pageSize, end=start+CONFIG.pageSize;
    const slice=state.filteredPoems.slice(start,end);
    const cont=$('#poem-cards');
    if(!cont) return;
    cont.innerHTML=slice.map(p=>`<div class="card poem-card" data-id="${p.id}"><h4>${p.title||'بدون عنوان'}</h4><p>${p.authorName||''}</p><button class="bookmark-btn"><i class="fa${state.bookmarkIds.has(p.id)?'-solid':'-regular'} fa-bookmark"></i></button></div>`).join('');
    $('#poem-pagination').textContent=`صفحة ${page}/${Math.ceil(state.filteredPoems.length/CONFIG.pageSize)}`;
    state.currentPoemPage=page;
    attachBookmarkHandlers();
  }

  function attachBookmarkHandlers(){
    $$(".bookmark-btn").forEach(btn=>{
      btn.addEventListener('click',()=>{
        const card=btn.closest('.poem-card');
        const id=card.dataset.id;
        if(state.bookmarkIds.has(id)) state.bookmarkIds.delete(id);
        else state.bookmarkIds.add(id);
        saveBookmarks();
        btn.querySelector('i').className=`fa${state.bookmarkIds.has(id)?'-solid':'-regular'} fa-bookmark`;
        updateLibraryCount();
      });
    });
  }

  // -------------------------------------------------------------------
  // Search handling
  // -------------------------------------------------------------------
  const poetSearch=debounce(()=>{
    const term=$('#poet-search-input').value.trim().toLowerCase();
    state.filteredPoets=term?state.poets.filter(p=>p.name.toLowerCase().includes(term)|| (p.country&&p.country.toLowerCase().includes(term))):state.poets.slice();
    renderPoets(1); updateKPIs(); drawCharts();
  },CONFIG.debounceDelay);
  const poemSearch=debounce(()=>{
    const term=$('#poem-search-input').value.trim().toLowerCase();
    state.filteredPoems=term?state.poems.filter(p=>p.title && p.title.toLowerCase().includes(term)|| (p.authorName&&p.authorName.toLowerCase().includes(term))):state.poems.slice();
    renderPoems(1); updateKPIs(); drawCharts();
  },CONFIG.debounceDelay);

  // -------------------------------------------------------------------
  // Bookmarks persistence
  // -------------------------------------------------------------------
  function loadBookmarks(){
    const data=localStorage.getItem('bookmarkedPoems');
    if(data){ try{state.bookmarkIds=new Set(JSON.parse(data));}catch(e){} }
    updateLibraryCount();
  }
  function saveBookmarks(){localStorage.setItem('bookmarkedPoems',JSON.stringify([...state.bookmarkIds]));}
  function updateLibraryCount(){$('#library-count').textContent=`${state.bookmarkIds.size} قصيدة محفوظة`;}

  // -------------------------------------------------------------------
  // Tabs
  // -------------------------------------------------------------------
  function initTabs(){
    $$(".nav-btn").forEach(b=>b.addEventListener('click',()=>{
      const t=b.dataset.tab;
      $$(".nav-btn").forEach(x=>x.classList.toggle('active',x===b));
      $$(".tab-pane").forEach(p=>p.classList.toggle('active',p.id===`tab-${t}`));
      if(t==='poets') renderPoets(state.currentPoetPage);
      if(t==='poems') renderPoems(state.currentPoemPage);
    }));
  }

  // -------------------------------------------------------------------
  // Loading overlay
  // -------------------------------------------------------------------
  function hideOverlay(){const o=$('#loading-overlay');if(o)o.style.display='none';}

  // -------------------------------------------------------------------
  // Init
  // -------------------------------------------------------------------
  async function init(){
    try{await loadData(); loadBookmarks(); initTabs();
      $('#poet-search-input').addEventListener('input', poetSearch);
      $('#poem-search-input').addEventListener('input', poemSearch);
      updateKPIs(); drawCharts(); renderPoets(1); renderPoems(1);
      hideOverlay();
    }catch(e){console.error(e);$('#loading-status').textContent='خطأ في تحميل البيانات';}
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init); else init();
})();
