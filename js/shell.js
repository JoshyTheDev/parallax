'use strict';
// Shared site chrome above the preserved scientific workspace.
(() => {
 const body=document.body, root=document.documentElement, onLive=/live\.html$/.test(location.pathname);
 ParallaxSite.mount({workspace:true});body.classList.add('px-shell');if(onLive)body.classList.add('px-live');
 const tools=document.querySelector('.site-tools');
 tools.innerHTML=`<details class="research-display"><summary aria-label="Display settings">Display</summary><div><label><input type="checkbox" id="px-tech"> Technical detail</label><label><input type="checkbox" id="px-light"> Light theme</label><label><input type="checkbox" id="px-motion"> Reduce motion</label></div></details><span hidden><button data-view-set="simple">Simple</button><button data-view-set="advanced">Advanced</button></span>`;
 const tabs=[['home','Research','research.html#home'],['results','Results','research.html#results'],['coverage','Coverage','research.html#coverage'],['live','Session replay','live.html'],['ws','Observations','research.html#ws'],['science','Scientific record','research.html#science']];
 const nav=document.createElement('nav');nav.className='research-tabs';nav.setAttribute('aria-label','Research views');nav.innerHTML='<div class="research-tabs-in">'+tabs.map(([id,l,h])=>`<a href="${h}" data-research="${id}">${l}</a>`).join('')+'</div>';document.querySelector('.site-header').after(nav);
 const mark=()=>{const raw=location.hash.slice(1);let k=onLive?'live':/results|precovery|candidates|orbits/.test(raw)?'results':raw.startsWith('coverage')?'coverage':raw.startsWith('science')?'science':/^(t=|g=|ws|inspect)/.test(raw)?'ws':'home';nav.querySelectorAll('a').forEach(a=>a.toggleAttribute('aria-current',a.dataset.research===k));body.dataset.section=k;};
 addEventListener('hashchange',mark);document.addEventListener('parallax-route',mark);mark();
 document.addEventListener('keydown',e=>{if(e.key==='Escape')tools.querySelector('details').open=false;});
 const tech=document.querySelector('#px-tech'),light=document.querySelector('#px-light'),motion=document.querySelector('#px-motion');
 const sync=()=>{tech.checked=root.dataset.view==='advanced';light.checked=root.dataset.theme==='light';};
 tech.onchange=()=>tools.querySelector(`[data-view-set="${tech.checked?'advanced':'simple'}"]`).click();
 light.onchange=()=>{root.dataset.theme=light.checked?'light':'dark';try{localStorage.setItem('parallax-theme',root.dataset.theme);}catch{}document.dispatchEvent(new CustomEvent('parallax-theme'));};
 try{motion.checked=localStorage.getItem('parallax-motion')==='reduce';}catch{}
 motion.onchange=()=>{try{motion.checked?localStorage.setItem('parallax-motion','reduce'):localStorage.removeItem('parallax-motion');}catch{}location.reload();};
 document.addEventListener('parallax-view',sync);sync();
 const footer=`<nav class="research-foot" aria-label="Research footer"><a href="documentation.html">Documentation</a><a href="methodology.html">Methodology</a><a href="${ParallaxSite.github}" target="_blank" rel="noopener noreferrer">GitHub</a><button type="button" data-research-motion>Reduce motion</button><p>Recorded research · no live connection. Images: Pan-STARRS1 DR2 (STScI/MAST), ZTF (NASA/IPAC IRSA). Orbits: JPL SBDB. No confirmed discoveries.</p></nav>`;
 // Research pages are independent scrolling surfaces; each receives the same footer.
 new MutationObserver(()=>{document.querySelectorAll('.demo-pg .dp-body, #sc-body, #rs-body').forEach(el=>{if(el.children.length&&!el.querySelector('.research-foot'))el.insertAdjacentHTML('beforeend',footer);});}).observe(body,{childList:true,subtree:true});
 body.addEventListener('click',e=>{if(e.target.closest('[data-research-motion]'))document.querySelector('[data-site-motion]').click();});
})();
