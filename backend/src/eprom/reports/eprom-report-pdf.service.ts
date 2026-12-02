import { BadRequestException, Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { PDFDocument as TemplateDocument, StandardFonts, rgb } from 'pdf-lib';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { siapkanBufferGambarUntukPdfKit } from '../../common/pdf-image.util';

const BULAN_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** "2026-12-02" -> "02 Desember 2026". Teks lain dikembalikan apa adanya. */
function tanggalIndonesia(value: unknown): string {
  const m = String(value ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(value ?? '-') || '-';
  return `${m[3]} ${BULAN_ID[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** ISO waktu -> "02 Desember 2026, 14.30 WITA". */
function waktuIndonesiaWITA(value: unknown): string {
  const date = new Date(String(value ?? ''));
  if (Number.isNaN(date.getTime())) return '-';
  const wita = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const dd = String(wita.getUTCDate()).padStart(2, '0');
  const jam = `${String(wita.getUTCHours()).padStart(2, '0')}.${String(wita.getUTCMinutes()).padStart(2, '0')}`;
  return `${dd} ${BULAN_ID[wita.getUTCMonth()]} ${wita.getUTCFullYear()}, ${jam} WITA`;
}

type ProjectInfo = { namaProject: string; kontrak: { vendor: { namaVendor: string } } };

const CHECKLIST = [
  ['Housekeeping', 'Area kerja bersih dari sampah dan material berserakan'],
  ['Housekeeping', 'Material dan peralatan tersusun rapi dan aman'],
  ['Housekeeping', 'Tempat sampah tersedia, memadai dan tidak meluap'],
  ['Akses & Jalur', 'Jalur pejalan kaki / evakuasi bebas hambatan'],
  ['Akses & Jalur', 'Jalur kendaraan dan area manuver aman'],
  ['Akses & Jalur', 'Rambu dan pembatas area berbahaya tersedia'],
  ['Pencahayaan', 'Pencahayaan area kerja mencukupi'],
  ['Ventilasi & Udara', 'Ventilasi / sirkulasi udara memadai'],
  ['Ventilasi & Udara', 'Debu, asap dan emisi dikendalikan'],
  ['Kebisingan', 'Paparan kebisingan dikendalikan'],
  ['Drainase', 'Drainase lancar, tidak ada genangan berbahaya'],
  ['Air & Sanitasi', 'Air bersih dan fasilitas cuci tangan tersedia'],
  ['Air & Sanitasi', 'Toilet / fasilitas sanitasi bersih dan layak'],
  ['Limbah', 'Limbah domestik dipilah dan dikelola'],
  ['Limbah', 'Limbah B3 disimpan dan diberi label sesuai ketentuan'],
  ['Bahan Kimia', 'Bahan kimia disimpan aman, label dan SDS tersedia'],
  ['Tumpahan', 'Tidak ada tumpahan oli / BBM / bahan kimia'],
  ['Cuaca & Panas', 'Pengendalian panas, hujan, petir dan cuaca ekstrem memadai'],
  ['Vegetasi & Lingkungan', 'Tidak ada gangguan lingkungan / erosi / pencemaran terlihat'],
  ['Fasilitas Darurat', 'APAR, P3K dan akses darurat tidak terhalang'],
];

@Injectable()
export class EpromReportPdfService {
  private logoPath(): string | null {
    const candidates = [
      join(process.cwd(), 'uploads', 'signatures', 'Logo PPA Official.png'),
      resolve(process.cwd(), '..', 'frontend', 'public', 'logos', 'Logo PPA Official.png'),
    ];
    return candidates.find(existsSync) ?? null;
  }

  private inspectionTemplatePath(): string {
    const candidates = [
      join(__dirname, 'templates', 'Form_Inspeksi_Lingkungan_Kerja.pdf'),
      join(process.cwd(), 'src', 'eprom', 'reports', 'templates', 'Form_Inspeksi_Lingkungan_Kerja.pdf'),
    ];
    const template = candidates.find(existsSync);
    if (!template) throw new Error('Template Form Inspeksi Lingkungan Kerja tidak ditemukan');
    return template;
  }

  private async document(build: (doc: PDFKit.PDFDocument) => void, options: PDFKit.PDFDocumentOptions = {}): Promise<Buffer> {
    return new Promise((resolveBuffer, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 32, bufferPages: true, ...options });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      doc.on('end', () => resolveBuffer(Buffer.concat(chunks)));
      doc.on('error', reject);
      build(doc);
      doc.end();
    });
  }

  private header(doc: PDFKit.PDFDocument, title: string) {
    const logo = this.logoPath();
    if (logo) doc.image(logo, 43, 23, { fit: [40, 34], align: 'center', valign: 'center' });
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#142b4f').text('PPA', 38, 59, { width: 50, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(13).fillColor('#142b4f').text(title, 105, 35, { align: 'center', width: 420 });
    doc.moveTo(32, 76).lineTo(563, 76).lineWidth(2).strokeColor('#d51f26').stroke();
    doc.y = 86;
  }

  private section(doc: PDFKit.PDFDocument, title: string) {
    doc.moveDown(0.2).font('Helvetica-Bold').fontSize(7.5);
    const y = doc.y;
    doc.rect(32, y, 531, 14).fill('#d40000');
    doc.fillColor('#ffffff').text(title, 35, y + 3.2, { width: 525 });
    doc.y = y + 16;
  }

  private field(doc: PDFKit.PDFDocument, label: string, value: unknown) {
    const y = doc.y;
    doc.rect(32, y, 118, 11).fill('#e7edf6');
    doc.rect(150, y, 413, 11).fill('#ffffff');
    doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#243b5a').text(label, 35, y + 2.1, { width: 112 });
    doc.font('Helvetica').text(String(value ?? '-'), 154, y + 2.1, { width: 405 });
    doc.moveTo(32, y + 11).lineTo(563, y + 11).lineWidth(0.35).strokeColor('#dce4ed').stroke();
    doc.y = y + 11;
  }

  async tenderEvaluation(report: any) {
    const money = (value: unknown) => `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
    const questions: [string, string][] = [['method', 'Metode kerja'], ['hsePresentation', 'Pengendalian K3'], ['finance', 'Kapasitas finansial'], ['warranty', 'Garansi'], ['experience', 'Pengalaman project'], ['boq', 'Penguasaan item pekerjaan'], ['organization', 'Struktur organisasi project'], ['equipmentReadiness', 'Kesiapan peralatan dan sumber daya'], ['workSchedule', 'Jadwal dan tahapan pelaksanaan'], ['mobilization', 'Mobilisasi manpower, material, peralatan'], ['riskMitigation', 'Risiko, kendala, dan mitigasi'], ['progressReporting', 'Koordinasi dan pelaporan progres']];
    return this.document((doc) => {
      this.header(doc, 'EVALUASI TENDER PPA');
      this.section(doc, 'IDENTITAS & PARAMETER TENDER');
      this.field(doc, 'Nama Paket Tender', report.namaTender);
      this.field(doc, 'HPS / Harga Internal', money(report.config?.internalPrice));
      this.field(doc, 'Minimum Manpower', report.config?.manpowerRequirement ?? '-');
      this.field(doc, 'Evaluator', report.config?.evaluatorName ?? '-');
      this.field(doc, 'Pejabat Penetap', report.config?.approverName ?? '-');
      this.section(doc, 'RANKING HASIL EVALUASI');
      report.vendors.forEach((v: any, i: number) => this.field(doc, `${i + 1}. ${v.namaVendor}`, v.eligible ? `Skor ${v.score}/100 | SPH ${money(v.data.finalSph)} | ${v.data.durationDays || '-'} hari | ${v.data.recommendationStatus === 'recommended' ? 'Direkomendasikan' : 'Tidak direkomendasikan'}` : 'Tidak memenuhi syarat wajib'));
      for (const vendor of report.vendors) {
        doc.addPage(); this.header(doc, `EVALUASI - ${String(vendor.namaVendor).toUpperCase()}`);
        const d = vendor.data ?? {};
        this.section(doc, 'A. IDENTITAS TENDER & RESPONS UNDANGAN');
        this.field(doc, 'Nama Vendor', vendor.namaVendor); this.field(doc, 'Undangan Dikirim', d.invitationDate || '-'); this.field(doc, 'Respons Diterima', d.responseDate || '-'); this.field(doc, 'Respons Vendor', d.response || '-');
        this.section(doc, 'B. PENAWARAN HARGA & DURASI');
        (d.sphRounds ?? []).forEach((r: any, i: number) => this.field(doc, `SPH Putaran ${i + 1}`, `${money(r.value)} | Deadline ${r.deadline || '-'} | Diterima ${r.receivedAt || '-'} | Verifikasi ${r.verification || '-'}`));
        this.field(doc, 'SPH Terakhir Sah', money(d.finalSph)); this.field(doc, 'Durasi Ditawarkan', `${d.durationDays || '-'} hari`);
        this.section(doc, 'C. DOKUMEN PENDUKUNG'); this.field(doc, 'Company Profile', `${d.adminScore || 0}/10 | ${vendor.evaluasi?.dokumenAdminFiles?.length || 0} file`); this.field(doc, 'Komitmen K3 / SHE', `${d.hseScore || 0}/10 | ${vendor.evaluasi?.dokumenHseFiles?.length || 0} file`);
        this.section(doc, 'D. PRESENTASI & PEMAHAMAN'); questions.forEach(([key, label]) => { const raw = d.presentation?.[key]; const score = raw === true ? 10 : raw === false ? 1 : Number(raw); this.field(doc, label, Number.isInteger(score) && score >= 1 && score <= 10 ? `${score}/10` : '-'); }); this.field(doc, 'Catatan Presentasi', d.presentationNotes || '-');
        this.section(doc, 'E. MANPOWER & PEMBERDAYAAN LOKAL'); this.field(doc, 'Manpower Ditawarkan', d.manpowerOffered || 0); this.field(doc, 'Tenaga Lokal', d.localWorkers || 0); this.field(doc, 'Tenaga Nonlokal', d.nonLocalWorkers || 0); this.field(doc, 'Persentase Lokal', `${vendor.localPercent}%`);
        this.section(doc, 'F. REKOMENDASI TENDER'); this.field(doc, 'Status', d.recommendationStatus === 'recommended' ? 'DIREKOMENDASIKAN' : 'TIDAK DIREKOMENDASIKAN'); this.field(doc, 'Catatan Keputusan', d.decisionNotes || '-'); this.field(doc, 'Skor Akhir', vendor.score === null ? 'Tidak memenuhi syarat' : `${vendor.score}/100`);
      }
    });
  }

  async constructionChecklist(data: any, project: ProjectInfo) {
    const photoUrls = Array.isArray(data?.fileUrls)
      ? data.fileUrls.filter((url: unknown): url is string => typeof url === 'string' && url.trim().length > 0)
      : [];
    const photos = (
      await Promise.all(
        photoUrls.map(async (url) => {
          try {
            const cleanPath = url.replace(/\\/g, '/').replace(/^\/+/, '');
            if (!cleanPath.startsWith('eprom/')) return null;
            const uploadsRoot = resolve(join(process.cwd(), 'uploads'));
            const absolutePath = resolve(join(uploadsRoot, cleanPath));
            if (!absolutePath.startsWith(uploadsRoot) || !existsSync(absolutePath)) return null;
            return await sharp(readFileSync(absolutePath))
              .rotate()
              .flatten({ background: '#ffffff' })
              .jpeg({ quality: 78, mozjpeg: true })
              .toBuffer();
          } catch {
            // Lampiran non-gambar atau rusak tetap tidak menggagalkan pembuatan PDF.
            return null;
          }
        }),
      )
    ).filter((photo): photo is Buffer => Buffer.isBuffer(photo));

    return this.document((doc) => {
      this.header(doc, 'CONSTRUCTION INSPECTION CHECKLIST');
      this.section(doc, 'A. INFORMASI UMUM PEKERJAAN');
      this.field(doc, 'Nama Proyek', project.namaProject);
      this.field(doc, 'Kontraktor / Vendor', project.kontrak.vendor.namaVendor);
      this.field(doc, 'Nomor Inspeksi', data.nomorInspeksi);
      this.field(doc, 'Tanggal Inspeksi', data.tanggal);
      this.field(doc, 'Kategori', data.kategori);
      this.field(doc, 'Jenis Pekerjaan', data.jenisPekerjaan);
      this.field(doc, 'Area / Lokasi', `${data.area || '-'} / ${data.lokasi || '-'}`);
      this.field(doc, 'Shop Drawing', data.shopDrawing);
      this.field(doc, 'Pengawas Vendor', data.pengawasVendor);
      const groups = new Map<string, any[]>();
      for (const row of Array.isArray(data.checklist) ? data.checklist : []) {
        const key = String(row?.bagian || 'E');
        groups.set(key, [...(groups.get(key) ?? []), row]);
      }
      for (const [bagian, rows] of groups) {
        this.section(doc, `${bagian}. CHECKLIST`);
        rows.forEach((row, index) => {
          const note = row?.catatan ? ` | Catatan: ${row.catatan}` : '';
          this.field(doc, `${index + 1}. ${row?.hasil || '-'}`, `${row?.pertanyaan || '-'}${note}`);
        });
      }
      this.section(doc, 'G. REVIEW & APPROVAL INSPECTOR (OWNER)');
      this.field(doc, 'Inspector PPA', data.inspector);
      this.field(doc, 'Keputusan', data.keputusan);
      this.field(doc, 'Catatan Inspector', data.catatanInspector || '-');
      this.field(doc, 'Status', 'APPROVED');

      if (photos.length > 0) {
        const columns = 2;
        const rows = 2;
        const gap = 12;
        const cardWidth = (531 - gap) / columns;
        const cardHeight = 310;

        photos.forEach((photo, index) => {
          const slot = index % (columns * rows);
          if (slot === 0) {
            doc.addPage();
            this.header(doc, 'CONSTRUCTION INSPECTION CHECKLIST');
            this.section(doc, `LAMPIRAN DOKUMENTASI FOTO (${index + 1}-${Math.min(index + columns * rows, photos.length)} DARI ${photos.length})`);
          }
          const column = slot % columns;
          const row = Math.floor(slot / columns);
          const x = 32 + column * (cardWidth + gap);
          const y = 108 + row * (cardHeight + gap);
          doc.roundedRect(x, y, cardWidth, cardHeight, 5).fillAndStroke('#ffffff', '#ccd7e5');
          doc.font('Helvetica-Bold').fontSize(7).fillColor('#243b5a').text(`Foto ${index + 1}`, x + 8, y + 8, {
            width: cardWidth - 16,
          });
          try {
            doc.image(photo, x + 8, y + 25, {
              fit: [cardWidth - 16, cardHeight - 33],
              align: 'center',
              valign: 'center',
            });
          } catch {
            doc.font('Helvetica').fontSize(7).fillColor('#b42318').text('Foto tidak dapat ditampilkan', x + 8, y + 40, {
              width: cardWidth - 16,
              align: 'center',
            });
          }
        });
      }
    });
  }

  async safetyObservation(
    type: 'KTA' | 'TTA',
    data: any,
    project: ProjectInfo,
    initialPhotos: Buffer[],
    closingPhotos: Buffer[] = [],
  ) {
    const prepare = async (photos: Buffer[]) => (
      await Promise.all(photos.map(async (photo) => {
        try { return await siapkanBufferGambarUntukPdfKit(photo); } catch { return null; }
      }))
    ).filter((photo): photo is Buffer => Buffer.isBuffer(photo));
    const [initial, closing] = await Promise.all([prepare(initialPhotos), prepare(closingPhotos)]);
    return this.document((doc) => {
      this.header(doc, `FORM OBSERVASI ${type}`);
      this.section(doc, 'A. INFORMASI OBSERVASI');
      this.field(doc, 'Jenis Observasi', type === 'KTA' ? 'Kondisi Tidak Aman (KTA)' : 'Tindakan Tidak Aman (TTA)');
      this.field(doc, 'Nama Proyek', project.namaProject);
      this.field(doc, 'Kontraktor / Vendor', project.kontrak.vendor.namaVendor);
      this.field(doc, 'Tanggal dan Waktu', data.tanggalWaktu);
      this.field(doc, 'Nama Pelapor', data.pelapor);
      this.field(doc, 'Area / Lokasi', `${data.area || '-'} / ${data.lokasi || '-'}`);
      this.section(doc, 'B. KLASIFIKASI TEMUAN');
      this.field(doc, 'Tingkat Risiko Awal', data.risiko);
      this.field(doc, 'Kategori', data.kategori);
      this.field(doc, 'Temuan', data.temuan);
      this.field(doc, 'Potensi Akibat / Bahaya', data.bahaya || '-');
      this.field(doc, 'Uraian', data.uraian);
      this.section(doc, 'C. TINDAKAN LANGSUNG');
      this.field(doc, 'Tindakan Pengamanan Awal', data.tindakanAwal || '-');
      this.field(doc, 'Status Tindakan Langsung', data.statusTindakan || '-');
      this.field(doc, 'Uraian Tindakan Langsung', data.uraianTindakan || '-');
      this.section(doc, 'D. TINDAK LANJUT TEMUAN');
      this.field(doc, 'PIC Tindak Lanjut', data.pic || '-');
      this.field(doc, 'Target Penyelesaian', data.target || '-');
      this.field(doc, 'Rencana Tindakan Perbaikan', data.rencana || '-');
      this.field(doc, 'Status Tindak Lanjut', data.statusTindakLanjut || 'Open');
      if (data.closedAt) this.field(doc, 'Tanggal Closed', new Date(data.closedAt).toLocaleString('id-ID', { timeZone: 'Asia/Makassar' }));

      const drawPhotos = (title: string, photos: Buffer[]) => {
        if (!photos.length) return;
        const columns = 2; const rows = 2; const gap = 12;
        const cardWidth = (531 - gap) / columns; const cardHeight = 310;
        photos.forEach((photo, index) => {
          const slot = index % (columns * rows);
          if (slot === 0) {
            doc.addPage(); this.header(doc, `FORM OBSERVASI ${type}`);
            this.section(doc, `${title} (${index + 1}-${Math.min(index + columns * rows, photos.length)} DARI ${photos.length})`);
          }
          const x = 32 + (slot % columns) * (cardWidth + gap);
          const y = 108 + Math.floor(slot / columns) * (cardHeight + gap);
          doc.roundedRect(x, y, cardWidth, cardHeight, 5).fillAndStroke('#ffffff', '#ccd7e5');
          doc.font('Helvetica-Bold').fontSize(7).fillColor('#243b5a').text(`Foto ${index + 1}`, x + 8, y + 8, { width: cardWidth - 16 });
          try { doc.image(photo, x + 8, y + 25, { fit: [cardWidth - 16, cardHeight - 33], align: 'center', valign: 'center' }); }
          catch { doc.font('Helvetica').fontSize(7).fillColor('#b42318').text('Foto tidak dapat ditampilkan', x + 8, y + 40, { width: cardWidth - 16, align: 'center' }); }
        });
      };
      drawPhotos('E. DOKUMENTASI TEMUAN', initial);
      drawPhotos('F. DOKUMENTASI PENUTUPAN / PERBAIKAN', closing);
    });
  }

  async daily(data: any, project: ProjectInfo, photos: Express.Multer.File[]) {
    const preparedPhotos = await Promise.all(photos.map(async photo => {
      try {
        return await sharp(photo.buffer)
          .rotate()
          .flatten({ background: '#ffffff' })
          .jpeg({ quality: 70, mozjpeg: true })
          .toBuffer();
      } catch { return null; }
    }));
    return this.document((doc) => {
      this.header(doc, `DAILY REPORT - ${project.namaProject.toUpperCase()}`);
      this.section(doc, 'INFORMASI GENERAL PROYEK');
      this.field(doc, 'Kontraktor', project.kontrak.vendor.namaVendor);
      this.field(doc, 'Tanggal', data.tanggal);
      this.field(doc, 'Waktu Pekerjaan', `${data.waktuMulai || '-'} s.d. ${data.waktuSelesai || '-'}`);
      this.field(doc, 'Lokasi', data.lokasi);
      this.field(doc, 'Hari Kerja Ke', data.hariKerjaKe);
      this.field(doc, 'Cuaca', `Pagi ${data.cuacaPagi || '-'} / Siang ${data.cuacaSiang || '-'} / Sore ${data.cuacaSore || '-'} / Malam ${data.cuacaMalam || '-'}`);
      this.section(doc, 'TIM STAFF PROYEK');
      const staffHeaderY = doc.y;
      doc.rect(32, staffHeaderY, 118, 13).fill('#993333');
      doc.rect(150, staffHeaderY, 413, 13).fill('#993333');
      doc.font('Helvetica-Bold').fontSize(6.5).fillColor('#ffffff').text('Jabatan', 35, staffHeaderY + 3.1, { width: 112, align: 'center' });
      doc.text('Nama Staff', 154, staffHeaderY + 3.1, { width: 405, align: 'center' });
      doc.y = staffHeaderY + 13;
      for (const row of data.staff ?? []) this.field(doc, row.jabatan || 'Jabatan', row.nama || '-');
      this.section(doc, 'LAPORAN PEKERJAAN & DOKUMENTASI');
      const docs = (data.dokumentasi ?? []).map((item: any, index: number) => ({ ...item, photo: preparedPhotos[index] }));
      const teams = ['Tim Sipil', 'Tim Baja', 'Tim MEP', 'Tim Arsitektur'];
      let pageStartY = doc.y;
      const startX = 32;
      const cardWidth = 531 / 5;
      const rowHeight = 120;
      const teamHeight = 12;
      const workHeight = 14;
      const imageHeight = 94;

      teams.forEach((team, teamIndex) => {
        if (teamIndex === 2) {
          doc.addPage();
          this.header(doc, `DAILY REPORT - ${project.namaProject.toUpperCase()}`);
          this.section(doc, 'LAPORAN PEKERJAAN & DOKUMENTASI (LANJUTAN)');
          pageStartY = doc.y;
        }
        const teamDocs = docs.filter((item: any) => item.tim === team).slice(0, 10);
        const teamOnPage = teamIndex % 2;
        for (let slot = 0; slot < 10; slot += 1) {
          const item = teamDocs[slot];
          const column = slot % 5;
          const photoRow = Math.floor(slot / 5);
          const x = startX + column * cardWidth;
          const y = pageStartY + (teamOnPage * 2 + photoRow) * rowHeight;
          doc.rect(x, y, cardWidth, teamHeight).fill('#a83b3d');
          doc.font('Helvetica-Bold').fontSize(6).fillColor('#fff').text(team, x + 2, y + 3, { width: cardWidth - 4, align: 'center' });
          doc.rect(x, y + teamHeight, cardWidth, workHeight).fill('#bd4b4d');
          doc.font('Helvetica-Bold').fontSize(5.2).fillColor('#fff').text(item?.pekerjaan || '-', x + 2, y + teamHeight + 2.8, { width: cardWidth - 4, height: workHeight - 3, align: 'center', ellipsis: true });
          doc.rect(x, y + teamHeight + workHeight, cardWidth, imageHeight).fillAndStroke('#ffffff', '#d8e0e8');
          if (item?.photo?.length) {
            try {
              doc.image(item.photo, x + 1, y + teamHeight + workHeight + 1, { fit: [cardWidth - 2, imageHeight - 2], align: 'center', valign: 'center' });
            } catch { /* gambar rusak ditampilkan sebagai kotak kosong */ }
          }
        }
      });
      doc.y = pageStartY + 4 * rowHeight;
    });
  }

  async inspection(data: any, project: ProjectInfo) {
    const pdf = await TemplateDocument.load(readFileSync(this.inspectionTemplatePath()));
    const page = pdf.getPage(0);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const ink = rgb(0.04, 0.08, 0.12);
    const yellow = rgb(1, 0.945, 0.79);
    const green = rgb(0.86, 0.94, 0.88);
    const write = (value: unknown, x: number, y: number, size = 5.5, maxWidth?: number, useBold = false) => page.drawText(String(value ?? ''), { x, y, size, font: useBold ? bold : font, color: ink, maxWidth });
    const centered = (value: unknown, x: number, width: number, y: number, size = 5.5, useBold = false, color = ink) => {
      const text = String(value ?? ''); const selectedFont = useBold ? bold : font;
      const textWidth = selectedFont.widthOfTextAtSize(text, size);
      page.drawText(text, { x: x + Math.max(2, (width - textWidth) / 2), y, size, font: selectedFont, color, maxWidth: width - 4 });
    };

    // Header mengikuti format laporan e-ProM: logo PPA di kiri dan judul di tengah.
    page.drawRectangle({ x: 48, y: 722, width: 516, height: 59, color: rgb(1, 1, 1) });
    const logoPath = this.logoPath();
    if (logoPath) {
      const logoBytes = readFileSync(logoPath);
      const logo = logoPath.toLowerCase().endsWith('.png') ? await pdf.embedPng(logoBytes) : await pdf.embedJpg(logoBytes);
      page.drawImage(logo, { x: 51, y: 742, width: 38, height: 33 });
    }
    centered('PPA', 50, 40, 733, 8, true);
    centered('FORM INSPEKSI LINGKUNGAN KERJA', 110, 400, 753, 10, true);
    page.drawLine({ start: { x: 50, y: 724 }, end: { x: 561, y: 724 }, thickness: 1.8, color: rgb(0.83, 0.08, 0.12) });

    // Bersihkan nilai contoh yang tercetak di template, lalu isi data proyek sebenarnya.
    page.drawRectangle({ x: 122, y: 648, width: 439, height: 60, color: yellow });
    [project.namaProject, project.kontrak.vendor.namaVendor, data.tanggal, data.inspektor, data.pic, data.shiftJam]
      .forEach((value, i) => write(value || '-', 126, 699 - i * 10, 5.6, 430));

    const checklist = data.checklist ?? [];
    // Gambar ulang seluruh tabel agar header dan setiap kolom konsisten serta rata tengah.
    const navy = rgb(0.09, 0.2, 0.32); const white = rgb(1, 1, 1);
    const checklistWidths = [24, 88, 148, 55, 130, 66];
    const checklistHeads = ['No', 'Kategori', 'Item Pemeriksaan', 'Hasil', 'Temuan / Keterangan', 'Risiko'];
    page.drawRectangle({ x: 50, y: 629.5, width: 511, height: 14, color: rgb(0.78, 0.08, 0.13) });
    page.drawText('CHECKLIST KONDISI LINGKUNGAN KERJA', { x: 52, y: 633.5, size: 5.2, font: bold, color: white });
    let tableX = 50;
    checklistWidths.forEach((width, i) => {
      page.drawRectangle({ x: tableX, y: 617.5, width, height: 12.5, color: navy });
      centered(checklistHeads[i], tableX, width, 621.5, 5.1, true, white); tableX += width;
    });
    page.drawRectangle({ x: 50, y: 357, width: 260, height: 261, color: white });
    page.drawRectangle({ x: 310, y: 357, width: 251, height: 261, color: yellow });
    CHECKLIST.forEach((definition, i) => {
      const row = checklist[i] ?? {};
      const y = 609 - i * 13.1;
      const hasil = row.hasil === 'N/A' ? '' : (row.hasil ?? '');
      const values = [i + 1, definition[0], definition[1], hasil, row.temuan ?? '', row.risiko ?? ''];
      tableX = 50;
      values.forEach((value, column) => { centered(value, tableX, checklistWidths[column], y, column === 2 ? 4.6 : 5); tableX += checklistWidths[column]; });
    });

    const baik = checklist.filter((row: any) => row.hasil === 'Baik').length;
    const tidakBaik = checklist.filter((row: any) => row.hasil === 'Tidak Baik').length;
    const na = checklist.filter((row: any) => row.hasil === 'N/A').length;
    // Ringkasan digambar sebagai satu tabel agar bidang biru dan hijau persis sejajar.
    page.drawRectangle({ x: 50, y: 339.5, width: 511, height: 12.5, color: rgb(0.78, 0.08, 0.13) });
    page.drawText('RINGKASAN HASIL INSPEKSI', { x: 52, y: 343.2, size: 5.2, font: bold, color: white });
    page.drawRectangle({ x: 50, y: 315.5, width: 210, height: 24.5, color: rgb(0.9, 0.93, 0.96) });
    page.drawRectangle({ x: 260, y: 315.5, width: 45, height: 24.5, color: green });
    const summaryLabels = ['Item diperiksa', 'Kondisi baik', 'Jumlah temuan', 'Tidak berlaku'];
    summaryLabels.forEach((label, i) => {
      const rowY = 334 - i * 6.12;
      write(label, 52, rowY, 5.2, 204, true);
      centered([checklist.length - na, baik, tidakBaik, na][i], 260, 45, rowY, 5.2, true);
    });

    // Samakan header dan isi tabel tindak lanjut dengan tabel checklist.
    const findingWidths = [24, 70, 125, 48, 105, 50, 60, 29];
    const findingHeads = ['No', 'Referensi Item', 'Uraian Temuan', 'Risiko', 'Tindakan Perbaikan', 'PIC', 'Target Selesai', 'Status'];
    page.drawRectangle({ x: 50, y: 295.5, width: 511, height: 14, color: rgb(0.78, 0.08, 0.13) });
    page.drawText('TINDAK LANJUT TEMUAN (PRIORITAS)', { x: 52, y: 299.5, size: 5.2, font: bold, color: white });
    tableX = 50;
    findingWidths.forEach((width, i) => {
      page.drawRectangle({ x: tableX, y: 283.5, width, height: 12.5, color: navy });
      centered(findingHeads[i], tableX, width, 287.5, 4.4, true, white); tableX += width;
    });
    page.drawRectangle({ x: 50, y: 199, width: 24, height: 85, color: white });
    page.drawRectangle({ x: 74, y: 199, width: 487, height: 85, color: yellow });

    const findings = (data.temuan ?? []).slice(0, 6);
    Array.from({ length: 6 }).forEach((_, i) => {
      const item = findings[i] ?? {};
      const y = 272 - i * 13.56;
      const values = [i + 1, item.referensi ?? '', item.uraian ?? '', item.risiko ?? '', item.tindakan ?? '', item.pic ?? '', item.target ?? '', item.status ?? ''];
      tableX = 50;
      values.forEach((value, column) => { centered(value, tableX, findingWidths[column], y, 4.7); tableX += findingWidths[column]; });
    });
    centered(data.kesimpulan ?? '', 52, 506, 172, 5.5);
    page.drawRectangle({ x: 76, y: 145, width: 56, height: 8, color: white });
    page.drawLine({ start: { x: 76, y: 144 }, end: { x: 132, y: 144 }, thickness: 0.5, color: ink });
    centered(data.inspektor ?? '', 76, 56, 147, 5.4, true);
    page.drawRectangle({ x: 350, y: 145, width: 56, height: 8, color: white });
    page.drawLine({ start: { x: 350, y: 144 }, end: { x: 406, y: 144 }, thickness: 0.5, color: ink });
    centered(data.pic ?? '', 350, 56, 147, 5.4, true);
    return Buffer.from(await pdf.save());
  }

  async p5m(data: any, project: ProjectInfo, photos: Express.Multer.File[]) {
    const preparedPhotos = await Promise.all(photos.slice(0, 4).map(async photo => {
      try { return await siapkanBufferGambarUntukPdfKit(photo.buffer); } catch { return null; }
    }));
    // Foto yang tidak terbaca (mis. HEIC iPhone/iPad) ditolak dengan pesan jelas,
    // bukan menghasilkan PDF berisi kotak "Gambar gagal dibaca".
    const gagal = preparedPhotos.map((photo, index) => (photo ? 0 : index + 1)).filter(Boolean);
    if (gagal.length) {
      const nama = gagal.map((nomor) => photos[nomor - 1]?.originalname || `Foto ${nomor}`).join(', ');
      throw new BadRequestException(
        `Foto dokumentasi tidak dapat dibaca: ${nama}. Gunakan foto JPG/PNG (foto HEIC dari iPhone/iPad belum didukung), lalu coba lagi.`,
      );
    }
    return this.document((doc) => {
      const margin = 22; const contentWidth = doc.page.width - margin * 2;
      const fit = (text: unknown, x: number, y: number, width: number, height: number, options: { bold?: boolean; size?: number; color?: string; align?: 'left'|'center'|'right' } = {}) => {
        const value = String(text || '-'); let size = options.size ?? 10; const align = options.align ?? 'left';
        doc.font(options.bold ? 'Helvetica-Bold' : 'Helvetica');
        while (size > 7 && doc.fontSize(size).heightOfString(value, { width, align, lineGap: 1 }) > height) size -= .5;
        doc.fontSize(size).fillColor(options.color ?? '#202631').text(value, x, y, { width, height, align, lineGap: 1, ellipsis: true });
      };
      const logo = this.logoPath();
      if (logo) { try { doc.image(logo, margin + 2, 20, { fit: [58, 58], align: 'center', valign: 'center' }); } catch { /* logo opsional */ } }
      doc.font('Helvetica-Bold').fontSize(15).fillColor('#147A70').text('SAFETY MEETING', margin + 72, 27, { width: contentWidth - 72 });
      doc.fontSize(24).fillColor('#111827').text('P5M', margin + 72, 52, { width: contentWidth - 72 });

      const formattedDate = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(data.activityDate));
      const peopleText = (people: any[]) => (Array.isArray(people) ? people : [])
        .map((person: any, index: number) => `${index + 1}. ${person?.name || '-'} - ${person?.position || '-'}`)
        .join('\n') || '-';
      const info = [['Tanggal', formattedDate], ['Lokasi', data.location], ['Pemateri', peopleText(data.speakers)], ['Peserta', data.participants]];
      const infoY = 94; const rowHeight = 58; const half = contentWidth / 2; const labelWidth = 92;
      doc.lineWidth(.8).strokeColor('#C6D0D8').rect(margin, infoY, contentWidth, rowHeight * 2).stroke();
      doc.moveTo(margin + half, infoY).lineTo(margin + half, infoY + rowHeight * 2).stroke();
      doc.moveTo(margin, infoY + rowHeight).lineTo(margin + contentWidth, infoY + rowHeight).stroke();
      info.forEach(([label, value], index) => {
        const column = index % 2; const row = Math.floor(index / 2); const x = margin + column * half; const y = infoY + row * rowHeight;
        fit(label, x + 12, y + 13, labelWidth - 18, 18, { bold: true });
        fit(value, x + labelWidth, y + 13, half - labelWidth - 10, 20);
      });

      const numbered = (value: unknown) => {
        const lines = String(value ?? '').split(/\r?\n/).map(line => line.trim().replace(/^\d+\s*[.)-]\s*/, '').replace(/^[-•]\s*/, '')).filter(Boolean);
        return lines.length ? lines.map((line, i) => `${i + 1}. ${line}`).join('\n') : '-';
      };
      const section = (title: string, value: unknown, y: number, height: number) => {
        doc.font('Helvetica-Bold').fontSize(13).fillColor('#147A70').text(title, margin, y, { width: contentWidth });
        const boxY = y + 24; doc.lineWidth(.8).strokeColor('#C6D0D8').fillColor('#FAFBFC').rect(margin, boxY, contentWidth, height).fillAndStroke();
        fit(value, margin + 12, boxY + 12, contentWidth - 24, height - 24);
        return boxY + height + 14;
      };
      let nextSectionY = section('Materi', numbered(data.topic), 222, 78);
      nextSectionY = section('Pengawas', peopleText(data.supervisors), nextSectionY, 82);

      doc.font('Helvetica-Bold').fontSize(13).fillColor('#147A70').text('Dokumentasi', margin, nextSectionY, { width: contentWidth });
      const gap = 12; const cardWidth = (contentWidth - gap) / 2; const cardHeight = 164; const startY = nextSectionY + 27;
      if (!photos.length) {
        doc.lineWidth(.8).strokeColor('#C6D0D8').roundedRect(margin, startY, contentWidth, 105, 8).stroke();
        fit('Belum ada dokumentasi.', margin, startY + 44, contentWidth, 20, { color: '#718091', align: 'center', size: 9 });
      } else photos.slice(0, 4).forEach((_photo, index) => {
        const x = margin + (index % 2) * (cardWidth + gap); const y = startY + Math.floor(index / 2) * (cardHeight + 12);
        doc.lineWidth(.8).strokeColor('#C6D0D8').roundedRect(x, y, cardWidth, cardHeight, 8).stroke();
        fit(`Dokumentasi ${index + 1}`, x, y + 10, cardWidth, 18, { bold: true, color: '#4D5A68', align: 'center', size: 9 });
        const photo = preparedPhotos[index];
        if (photo) { try { doc.image(photo, x + 8, y + 30, { fit: [cardWidth - 16, 122], align: 'center', valign: 'center' }); }
        catch { fit('Gambar gagal dibaca.', x, y + 88, cardWidth, 18, { color: '#788697', align: 'center', size: 8 }); } }
        else fit('Gambar gagal dibaca.', x, y + 88, cardWidth, 18, { color: '#788697', align: 'center', size: 8 });
      });
    });
  }

  // ==================================================
  // Halaman foto 2x2 (dipakai Inspeksi Peralatan & Fatigue Test)
  // ==================================================
  private async siapkanFoto(photos: Buffer[]): Promise<Buffer[]> {
    return (
      await Promise.all(photos.map(async (photo) => {
        try { return await siapkanBufferGambarUntukPdfKit(photo); } catch { return null; }
      }))
    ).filter((photo): photo is Buffer => Buffer.isBuffer(photo));
  }

  private halamanFoto(doc: PDFKit.PDFDocument, judulDokumen: string, judulBagian: string, photos: Buffer[]) {
    if (!photos.length) return;
    const columns = 2; const rows = 2; const gap = 12;
    const cardWidth = (531 - gap) / columns; const cardHeight = 310;
    photos.forEach((photo, index) => {
      const slot = index % (columns * rows);
      if (slot === 0) {
        doc.addPage(); this.header(doc, judulDokumen);
        this.section(doc, `${judulBagian} (${index + 1}-${Math.min(index + columns * rows, photos.length)} DARI ${photos.length})`);
      }
      const x = 32 + (slot % columns) * (cardWidth + gap);
      const y = 108 + Math.floor(slot / columns) * (cardHeight + gap);
      doc.roundedRect(x, y, cardWidth, cardHeight, 5).fillAndStroke('#ffffff', '#ccd7e5');
      doc.font('Helvetica-Bold').fontSize(7).fillColor('#243b5a').text(`Foto ${index + 1}`, x + 8, y + 8, { width: cardWidth - 16 });
      try { doc.image(photo, x + 8, y + 25, { fit: [cardWidth - 16, cardHeight - 33], align: 'center', valign: 'center' }); }
      catch { doc.font('Helvetica').fontSize(7).fillColor('#b42318').text('Foto tidak dapat ditampilkan', x + 8, y + 40, { width: cardWidth - 16, align: 'center' }); }
    });
  }

  /** Baris tabel sederhana dengan tinggi mengikuti teks terpanjang; pindah halaman bila penuh. */
  private barisTabel(doc: PDFKit.PDFDocument, judulDokumen: string, kolom: Array<{ teks: string; lebar: number; warna?: string; tebal?: boolean }>, latar = '#ffffff') {
    doc.fontSize(6.5);
    const tinggi = Math.max(12, ...kolom.map((k) => doc.font(k.tebal ? 'Helvetica-Bold' : 'Helvetica').heightOfString(k.teks || '-', { width: k.lebar - 6 }) + 5));
    if (doc.y + tinggi > doc.page.height - 40) { doc.addPage(); this.header(doc, judulDokumen); }
    const y = doc.y; let x = 32;
    for (const k of kolom) {
      doc.rect(x, y, k.lebar, tinggi).fillAndStroke(latar, '#dce4ed');
      doc.font(k.tebal ? 'Helvetica-Bold' : 'Helvetica').fontSize(6.5).fillColor(k.warna ?? '#243b5a').text(k.teks || '-', x + 3, y + 2.5, { width: k.lebar - 6 });
      x += k.lebar;
    }
    doc.y = y + tinggi;
  }

  async equipmentInspection(data: any, project: ProjectInfo, initialPhotos: Buffer[], closingPhotos: Buffer[] = []) {
    const [awal, penutupan] = await Promise.all([this.siapkanFoto(initialPhotos), this.siapkanFoto(closingPhotos)]);
    const judul = 'INSPEKSI PERALATAN KONSTRUKSI';
    return this.document((doc) => {
      this.header(doc, judul);
      this.section(doc, 'A. INFORMASI INSPEKSI');
      this.field(doc, 'Nama Proyek', project.namaProject);
      this.field(doc, 'Kontraktor / Vendor', project.kontrak.vendor.namaVendor);
      this.field(doc, 'Nama Pengawas', data.pengawas);
      this.field(doc, 'Tanggal', tanggalIndonesia(data.tanggal));
      this.field(doc, 'Jenis Peralatan', data.jenisPeralatan);
      this.field(doc, 'Merk / Tipe', data.merk || '-');
      this.field(doc, 'Nomor Unit / No. KIP', data.nomorUnit);
      this.field(doc, 'Jenis Inspeksi', data.jenisInspeksi);
      this.section(doc, 'B. CHECKLIST FUNGSI & SAFETY');
      this.barisTabel(doc, judul, [
        { teks: 'No', lebar: 22, tebal: true }, { teks: 'Item Pemeriksaan', lebar: 240, tebal: true }, { teks: 'Aspek', lebar: 50, tebal: true },
        { teks: 'Hasil', lebar: 55, tebal: true }, { teks: 'Temuan / Alasan N/A', lebar: 164, tebal: true },
      ], '#e7edf6');
      (Array.isArray(data.checklist) ? data.checklist : []).forEach((baris: any, index: number) => {
        this.barisTabel(doc, judul, [
          { teks: String(index + 1), lebar: 22 }, { teks: baris.item, lebar: 240 }, { teks: baris.aspek, lebar: 50 },
          { teks: baris.hasil, lebar: 55, tebal: true, warna: baris.hasil === 'Tidak Baik' ? '#b42318' : baris.hasil === 'Baik' ? '#166534' : '#7a5b00' },
          { teks: baris.catatan || '-', lebar: 164 },
        ]);
      });
      doc.moveDown(0.4);
      this.section(doc, 'C. KESIMPULAN');
      this.field(doc, 'Kesimpulan', data.kesimpulan);
      this.field(doc, 'Status Temuan', data.statusTindakLanjut || 'Tidak ada temuan');
      if (data.closedAt) {
        this.field(doc, 'Tanggal Closing', waktuIndonesiaWITA(data.closedAt));
        this.field(doc, 'Tindakan Perbaikan', data.catatanClosing || '-');
        this.field(doc, 'Ditutup Oleh', data.ditutupOleh || '-');
      }
      this.halamanFoto(doc, judul, 'D. DOKUMENTASI AKTUAL', awal);
      this.halamanFoto(doc, judul, 'E. DOKUMENTASI SETELAH PERBAIKAN', penutupan);
    });
  }

  async fatigueTest(data: any, project: ProjectInfo, activityPhotos: Buffer[], attendancePhotos: Buffer[]) {
    const [kegiatan, absensi] = await Promise.all([this.siapkanFoto(activityPhotos), this.siapkanFoto(attendancePhotos)]);
    const judul = 'FATIGUE TEST ACTIVITY REPORT';
    return this.document((doc) => {
      this.header(doc, judul);
      this.section(doc, '01 - INFORMASI KEGIATAN');
      this.field(doc, 'Nama Vendor', project.kontrak.vendor.namaVendor);
      this.field(doc, 'Project', project.namaProject);
      this.field(doc, 'Tanggal / Jam', `${tanggalIndonesia(data.tanggal)}${data.jam ? `, ${String(data.jam).replace(':', '.')} WITA` : ''}`);
      this.field(doc, 'Lokasi', data.lokasi);
      this.field(doc, 'Nama Pengawas', data.pengawas);
      this.field(doc, 'Nama Pemateri', data.pemateri);
      this.field(doc, 'Petugas Pemeriksa', data.pemeriksa);
      this.field(doc, 'Materi Kegiatan', data.materi);
      this.section(doc, '02 - REKAP HASIL PEMERIKSAAN');
      const total = Number(data.jumlahDiperiksa) || 0; const temuan = Number(data.jumlahTemuan) || 0;
      this.field(doc, 'Jumlah Diperiksa', total);
      this.field(doc, 'Tanpa Temuan', Math.max(0, total - temuan));
      this.field(doc, 'Dengan Temuan', temuan);
      this.field(doc, 'Persentase Temuan', total ? `${((temuan / total) * 100).toFixed(1)}%` : '0%');
      const daftar = Array.isArray(data.temuan) ? data.temuan : [];
      if (daftar.length) {
        doc.moveDown(0.4);
        this.section(doc, '03 - DETAIL TEMUAN');
        this.barisTabel(doc, judul, [
          { teks: 'No', lebar: 20, tebal: true }, { teks: 'Nama / NRP / Jabatan', lebar: 95, tebal: true }, { teks: 'Temuan', lebar: 95, tebal: true },
          { teks: 'Tindakan Penanganan', lebar: 95, tebal: true }, { teks: 'Keputusan Bekerja', lebar: 70, tebal: true }, { teks: 'Pemberi Keputusan', lebar: 60, tebal: true },
          { teks: 'Status / Closing', lebar: 96, tebal: true },
        ], '#e7edf6');
        daftar.forEach((t: any, i: number) => this.barisTabel(doc, judul, [
          { teks: String(i + 1), lebar: 20 },
          { teks: [t.nama, t.nrp, t.jabatan].filter(Boolean).join(' / '), lebar: 95 },
          { teks: t.temuan, lebar: 95 }, { teks: t.tindakan, lebar: 95 },
          { teks: t.keputusan, lebar: 70, tebal: true, warna: t.keputusan === 'Tidak diizinkan bekerja' ? '#b42318' : t.keputusan === 'Diizinkan bekerja' ? '#166534' : '#7a5b00' },
          { teks: t.pemberiKeputusan, lebar: 60 },
          { teks: `${t.status || 'Open'}${t.catatanClosing ? ` - ${t.catatanClosing}` : ''}`, lebar: 96 },
        ]));
      }
      doc.moveDown(0.4);
      doc.font('Helvetica-Oblique').fontSize(6.5).fillColor('#64748b').text('Tanpa temuan bukan penetapan otomatis fit to work. Keputusan bekerja dicatat berdasarkan evaluasi petugas berwenang.', 32, doc.y, { width: 531 });
      this.halamanFoto(doc, judul, '04 - FOTO KEGIATAN', kegiatan);
      this.halamanFoto(doc, judul, '05 - FOTO ABSENSI', absensi);
    });
  }
}
