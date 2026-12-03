import {pptxSlideCount} from './pricing.mjs';

let pdfLibrary;
async function loadPdfLibrary() {
  if(!pdfLibrary)pdfLibrary=import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.min.mjs').then(lib=>{
    lib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';
    return lib;
  }).catch(error=>{pdfLibrary=null;throw error});
  return pdfLibrary;
}

export async function detectPageCount(file) {
  const ext=file.name.split('.').pop().toLowerCase();
  if(['jpg','jpeg','png','bmp','webp'].includes(ext))return {count:1,note:'One image = one printed page. Confirm if you need a different layout.'};
  if(ext==='pdf'){
    const lib=await loadPdfLibrary();
    const task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false});
    // Password-protected PDFs need a manual count rather than a hanging prompt.
    task.onPassword=()=>task.destroy();
    const timer=setTimeout(()=>task.destroy(),20000);
    try {const pdf=await task.promise;return {count:pdf.numPages,note:'Page count detected from the PDF.'};}
    finally {clearTimeout(timer);await task.destroy();}
  }
  if(ext==='pptx')return {count:pptxSlideCount(await file.arrayBuffer()),note:'Slides detected. Assumes one slide per printed page, including hidden slides. Adjust for your print layout.'};
  return {count:null,note:'Enter the pages shown in print preview, or upload a PDF for automatic counting. Word and Excel pagination depends on print settings.'};
}
