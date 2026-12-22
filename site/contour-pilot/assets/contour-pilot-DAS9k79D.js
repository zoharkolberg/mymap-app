const S=`Israel contours il-cop30-v1
Independent derived data, without official endorsement.

produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

Redistribution and public communication are subject to the obligations in Article 6 of COP-DEM-GLO-30-F. Keep these notices, do not imply endorsement and require subsequent distributors to comply with the same obligations.
https://docs.sentinel-hub.com/api/latest/static/files/data/dem/resources/license/License-COPDEM-30.pdf
`,V={notice:S};function E(m,r,g,y,h){const d=g+"-source",o=document.createElement("section");o.className="contour-pilot",o.innerHTML=`
    <strong>Contours · Israel</strong>
    <div role="group" aria-label="Contour source">
      <button type="button" value="otm">OpenTopoMap</button>
      <button type="button" value="cop" title="204 MB on first use">Copernicus</button>
      <button type="button" value="off">Off</button>
    </div>
    <p role="status"></p>
    <button type="button" hidden>Retry</button>
    <details><summary>Copernicus · licence</summary><p></p></details>`,o.querySelector("details p").textContent=V.notice,m.prepend(o);const a=[...o.querySelectorAll("div button")],C=o.querySelector("[role=status]"),f=o.querySelector("button[hidden]");let t="otm";try{const e=localStorage.getItem(d);a.some(s=>s.getAttribute("value")===e)&&(t=e)}catch{}let i,c=!1;const u={otm:{message:"Copernicus · 204 MB on first use"},cop:{},off:{}};function l(){for(const e of a)e.setAttribute("aria-pressed",String(e.getAttribute("value")===t));C.textContent=u[t].message||"",f.hidden=!u[t].error}function n(e,s){u[e]=s,e===t&&l()}async function v(){try{const e=await y((s,b,M)=>{n("cop",{message:`${M==="verify"?"Verifying":"Downloading"} · ${Math.floor(100*s/b)}% of ${Math.round(b/1e6)} MB`})});await r.openVectorContours(e,"cop"),c=!0,r.setVectorContoursVisible(t==="cop","cop"),n("cop",{message:"Saved offline · zoom 10+"})}catch(e){n("cop",{message:e.message,error:!0})}}function p(e){t=e;try{localStorage.setItem(d,t)}catch{}if(r.setVectorContoursVisible(t==="otm"),r.setVectorContoursVisible(t==="cop"&&c,"cop"),l(),t==="otm")return h();if(t==="cop"&&!c)return i||(n("cop",{message:"Checking local archive…"}),i=v().finally(()=>{i=null})),i}for(const e of a)e.onclick=()=>p(e.getAttribute("value"));return f.onclick=()=>p(t),l(),{get mode(){return t},select:p,update:n,failed(e){c=!1,n("cop",{message:e.message,error:!0})}}}export{E as createContourPilot};
