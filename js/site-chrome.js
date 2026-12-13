// Shared public-site navigation and footer. No service calls or runtime dependencies.
(() => {
 const github='https://github.com/JoshyTheDev/parallax/tree/main';
 const icon='<svg class="gh-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .297C5.37.297 0 5.67 0 12.297c0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.043-1.61-4.043-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.09-.745.083-.73.083-.73 1.205.084 1.838 1.237 1.838 1.237 1.07 1.835 2.807 1.305 3.492.998.108-.776.418-1.305.762-1.605-2.665-.3-5.467-1.332-5.467-5.93 0-1.31.467-2.38 1.236-3.22-.135-.303-.54-1.524.105-3.176 0 0 1.008-.322 3.3 1.23A11.5 11.5 0 0 1 12 6.297c1.02.005 2.045.138 3.003.404 2.29-1.552 3.295-1.23 3.295-1.23.648 1.652.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>';
 const items=[['home','Home','index.html'],['research','Research','research.html#home'],['methodology','Methodology','methodology.html'],['documentation','Documentation','documentation.html']];
 const page=location.pathname.split('/').pop()||'index.html';
 const active=page==='index.html'?'home':page==='methodology.html'?'methodology':page==='documentation.html'?'documentation':/research|live|asteroid/.test(page)?'research':'start';
 const links=()=>items.map(([id,label,href])=>`<a href="${href}" data-nav="${id}"${id===active?' aria-current="page"':''}>${label}</a>`).join('')+`<a class="github" href="${github}" target="_blank" rel="noopener noreferrer">${icon}GitHub</a>`;
 function mount({workspace=false}={}) {
  document.querySelector('header.nav')?.remove();document.querySelector('footer.foot')?.remove();
  document.body.insertAdjacentHTML('afterbegin',`<header class="site-header${workspace?' px-head':''}"><div class="site-header-in"><a class="site-brand" href="index.html" aria-label="Parallax home"><img src="brand/parallax-wordmark-compact-dark.svg" alt="Parallax" height="18"></a><nav class="site-links px-nav" aria-label="Primary">${links()}</nav><div class="site-tools"></div><a class="site-start" href="get-started.html"${active==='start'?' aria-current="page"':''}>Get started</a><button class="site-menu" aria-controls="site-mobile" aria-expanded="false" aria-label="Open navigation">☰</button></div><nav id="site-mobile" hidden aria-label="Mobile navigation">${links()}<a href="get-started.html"${active==='start'?' aria-current="page"':''}>Get started</a></nav></header>`);
  const menu=document.querySelector('.site-menu'), mobile=document.querySelector('#site-mobile');
  const close=()=>{mobile.hidden=true;menu.setAttribute('aria-expanded','false');};
  menu.onclick=()=>{mobile.hidden=!mobile.hidden;menu.setAttribute('aria-expanded',String(!mobile.hidden));};
  mobile.onclick=e=>{if(e.target.closest('a'))close();};
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  document.addEventListener('click',e=>{if(!e.target.closest('.site-header'))close();});
  const foot=document.createElement('footer');foot.className='site-footer';foot.innerHTML=`<div class="site-footer-in"><nav aria-label="Footer"><a href="documentation.html">Documentation</a><a href="methodology.html">Methodology</a><a class="github" href="${github}" target="_blank" rel="noopener noreferrer">${icon}GitHub</a><button type="button" data-site-motion>Reduce motion</button></nav><p>Recorded research demonstration · read-only · no live connection.<br>Images: Pan-STARRS1 DR2 (STScI/MAST), ZTF (NASA/IPAC IRSA). Orbits: JPL Small-Body Database. No confirmed discoveries.</p></div>`;document.body.append(foot);if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>document.body.append(foot),{once:true});
  const motion=foot.querySelector('[data-site-motion]');let reduced=false;try{reduced=localStorage.getItem('parallax-motion')==='reduce';}catch{}
  motion.textContent=reduced?'Allow motion':'Reduce motion';motion.setAttribute('aria-pressed',String(reduced));
  motion.onclick=()=>{try{reduced?localStorage.removeItem('parallax-motion'):localStorage.setItem('parallax-motion','reduce');}catch{}location.reload();};
 }
 window.ParallaxSite={mount,github,icon};
})();
