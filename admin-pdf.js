/* Bianchi Automotores · Exportación de "Ficha de stock" a PDF (jsPDF + autoTable por CDN, se cargan solo al usar el botón). */
(function (global) {
  'use strict';
  const LIBS = [
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js'
  ];
  const AGENCIA = {
    nombre: 'BIANCHI AUTOMOTORES',
    direccion: 'San Martín 2162 · San Miguel de Tucumán',
    contacto: 'WhatsApp: +54 9 381 467 0641',
    web: 'Instagram: @bianchiautomotores.tuc'
  };
  const GOLD = [201, 168, 76], BLACK = [10, 10, 10], GREY = [245, 244, 240];
  const nf = new Intl.NumberFormat('es-AR');

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + src));
      document.head.appendChild(s);
    });
  }
  let libsP = null;
  function ensureLibs() {
    if (!libsP) {
      libsP = (async () => {
        if (!global.jspdf) await loadScript(LIBS[0]);
        if (!(global.jspdf.jsPDF.API && global.jspdf.jsPDF.API.autoTable)) await loadScript(LIBS[1]);
      })().catch(e => { libsP = null; throw e; });
    }
    return libsP;
  }

  /** Carga LOGO.png reducido a PNG blanco nítido para fondo negro. Si falla, el encabezado usa texto. */
  function loadLogo() {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        try {
          const k = Math.min(1, 440 / img.naturalWidth), c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, c.width, c.height);
          const id = ctx.getImageData(0, 0, c.width, c.height), d = id.data;
          for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] > 0) { d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; }
          }
          ctx.putImageData(id, 0, 0);
          resolve({ data: c.toDataURL('image/png'), w: c.width, h: c.height });
        } catch (e) { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = 'LOGO.png';
    });
  }

  const titulo = v => [v.marca, v.modelo, v.version].filter(Boolean).join(' ').toUpperCase()
    .replace(/(\d)I\b/g, '$1i').replace(/(\d)X(\d)/g, '$1x$2');
  const precio = v => {
    const p = [];
    if (+v.listaUSD > 0) p.push('US$ ' + nf.format(Math.round(v.listaUSD)));
    if (+v.listaARS > 0) p.push('$ ' + nf.format(Math.round(v.listaARS)));
    return p.length ? p.join('\n') : 'Consultar';
  };
  const fechaHoy = () => {
    const d = new Date();
    return [d.getDate(), d.getMonth() + 1, d.getFullYear()].map((n, i) => i < 2 ? String(n).padStart(2, '0') : n).join('/');
  };

  async function stock(vehicles) {
    await ensureLibs();
    const logo = await loadLogo();
    const { jsPDF } = global.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 14;

    const list = vehicles.slice().sort((a, b) => titulo(a).localeCompare(titulo(b), 'es'));
    const body = list.map((v, i) => [
      i + 1, titulo(v), String(v.anio || ''), (Number(v.km) > 0 ? nf.format(v.km) : '0') + ' km',
      v.color || '—', precio(v)
    ]);

    function header() {
      doc.setFillColor(...BLACK); doc.rect(0, 0, W, 34, 'F');
      doc.setFillColor(...GOLD); doc.rect(0, 34, W, 2, 'F');
      if (logo) {
        const maxW = 54, maxH = 20;
        let w = maxH * logo.w / logo.h, h = maxH;
        if (w > maxW) { w = maxW; h = maxW * logo.h / logo.w; }
        doc.addImage(logo.data, 'PNG', M, (34 - h) / 2, w, h);
      } else {
        doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
        doc.text(AGENCIA.nombre, M, 20);
      }
      doc.setTextColor(...GOLD);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5);
      doc.text(AGENCIA.nombre, W - M, 12, { align: 'right' });
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      doc.text(AGENCIA.direccion, W - M, 18.5, { align: 'right' });
      doc.text(AGENCIA.contacto, W - M, 24, { align: 'right' });
      doc.text(AGENCIA.web, W - M, 29.5, { align: 'right' });
    }

    doc.autoTable({
      head: [['N°', 'Vehículo', 'Año', 'Kilometraje', 'Color', 'Precio de lista']],
      body,
      startY: 66,
      margin: { top: 44, left: M, right: M, bottom: 18 },
      theme: 'grid',
      styles: {
        font: 'helvetica', fontSize: 9, cellPadding: 3,
        lineColor: [215, 211, 200], lineWidth: 0.2,
        textColor: [26, 26, 29], valign: 'middle'
      },
      headStyles: { fillColor: BLACK, textColor: [224, 192, 116], fontStyle: 'bold', halign: 'center' },
      alternateRowStyles: { fillColor: GREY },
      columnStyles: {
        0: { halign: 'center', cellWidth: 11 },
        1: { fontStyle: 'bold', cellWidth: 'auto' },
        2: { halign: 'center', cellWidth: 16 },
        3: { halign: 'right', cellWidth: 28 },
        4: { cellWidth: 32 },
        5: { halign: 'right', fontStyle: 'bold', cellWidth: 34 }
      },
      didDrawPage: data => {
        header();
        if (data.pageNumber === 1) {
          doc.setTextColor(...BLACK); doc.setFont('helvetica', 'bold'); doc.setFontSize(22);
          doc.text('STOCK DISPONIBLE', M, 50);
          doc.setFillColor(...GOLD); doc.rect(M, 52.5, 34, 1.3, 'F');
          doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(110, 106, 96);
          doc.text(`Actualizado al ${fechaHoy()}  ·  ${list.length} ${list.length === 1 ? 'unidad' : 'unidades'}`, M, 59.5);
        }
      }
    });

    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      doc.setDrawColor(215, 211, 200); doc.setLineWidth(0.2); doc.line(M, H - 13, W - M, H - 13);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(110, 106, 96);
      doc.text('Precios y disponibilidad sujetos a cambios sin previo aviso.', M, H - 8);
      doc.text(`Página ${p} de ${pages}`, W - M, H - 8, { align: 'right' });
    }
    const d = new Date(), iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    doc.save(`Bianchi-Stock-Disponible-${iso}.pdf`);
  }

  global.BianchiPdf = { stock };
})(window);
