"use client";

// ==================================================
// Dialog "Akun Saya" bersama untuk semua menu profil (ModuleShell,
// PortalShell, beranda HC). Tab Profil: nama, username, email, nomor
// telepon. Tab Password: ganti password. Tersimpan ke /auth/profile dan
// /auth/change-password lalu sesi lokal ikut diperbarui.
// ==================================================

import { Eye, EyeOff, KeyRound, RefreshCw, Save, UserCog, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { formatRole, getAccessToken, getStoredUser, saveStoredUser, type PortalUser } from "@/lib/access-control";
import styles from "./akun-saya-dialog.module.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api";

export type TabAkun = "profil" | "password";

type ProfilLengkap = PortalUser & { email?: string | null; phoneNumber?: string | null };

function dariUser(u: ProfilLengkap | null) {
  return {
    name: u?.name || "",
    username: u?.username || "",
    email: u?.email || "",
    phoneNumber: u?.phoneNumber || "",
  };
}

async function bacaPesan(response: Response, cadangan: string) {
  try {
    const hasil = await response.json();
    const pesan = Array.isArray(hasil?.message) ? hasil.message[0] : hasil?.message;
    return { hasil, pesan: (pesan as string) || cadangan };
  } catch {
    return { hasil: null, pesan: cadangan };
  }
}

export function AkunSayaDialog({
  tabAwal,
  onTutup,
  onTersimpan,
}: {
  tabAwal: TabAkun;
  onTutup: () => void;
  onTersimpan?: (user: PortalUser) => void;
}) {
  const [tab, setTab] = useState<TabAkun>(tabAwal);
  const [profil, setProfil] = useState(() => dariUser(getStoredUser() as ProfilLengkap | null));
  const [role, setRole] = useState(() => getStoredUser()?.role || "");
  const [sandi, setSandi] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [lihatSandi, setLihatSandi] = useState(false);
  const [memuat, setMemuat] = useState(() => Boolean(getAccessToken()));
  const [proses, setProses] = useState(false);
  const [galat, setGalat] = useState("");
  const [sukses, setSukses] = useState("");

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    void fetch(`${API_URL}/auth/profile`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const u = (await response.json()) as ProfilLengkap;
        setProfil(dariUser(u));
        setRole(u.role || "");
      })
      .catch(() => undefined)
      .finally(() => setMemuat(false));
  }, []);

  useEffect(() => {
    const tekan = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !proses) onTutup();
    };
    document.addEventListener("keydown", tekan);
    return () => document.removeEventListener("keydown", tekan);
  }, [onTutup, proses]);

  const gantiTab = (berikut: TabAkun) => {
    setTab(berikut);
    setGalat("");
    setSukses("");
  };

  async function simpanProfil(event: FormEvent) {
    event.preventDefault();
    const token = getAccessToken();
    if (!token) return;
    setProses(true);
    setGalat("");
    setSukses("");
    try {
      const response = await fetch(`${API_URL}/auth/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: profil.name.trim(),
          username: profil.username.trim(),
          email: profil.email.trim(),
          phoneNumber: profil.phoneNumber.trim(),
        }),
      });
      const { hasil, pesan } = await bacaPesan(response, "Profil gagal diperbarui");
      if (!response.ok) throw new Error(pesan);

      const lama = getStoredUser();
      const baru = { ...(lama || {}), ...(hasil.user || {}) } as PortalUser;
      saveStoredUser(baru);
      if (hasil.accessToken) {
        const storage = localStorage.getItem("hcga_access_token") ? localStorage : sessionStorage;
        storage.setItem("hcga_access_token", hasil.accessToken);
      }
      onTersimpan?.(baru);
      setSukses("Profil berhasil diperbarui.");
    } catch (error) {
      setGalat(error instanceof Error ? error.message : "Profil gagal diperbarui");
    } finally {
      setProses(false);
    }
  }

  async function simpanSandi(event: FormEvent) {
    event.preventDefault();
    if (sandi.newPassword !== sandi.confirmPassword) {
      setGalat("Konfirmasi password baru tidak sama");
      return;
    }
    const token = getAccessToken();
    if (!token) return;
    setProses(true);
    setGalat("");
    setSukses("");
    try {
      const response = await fetch(`${API_URL}/auth/change-password`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(sandi),
      });
      const { pesan } = await bacaPesan(response, "Password gagal diperbarui");
      if (!response.ok) throw new Error(pesan);
      setSandi({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setSukses("Password berhasil diganti. Gunakan password baru saat login berikutnya.");
    } catch (error) {
      setGalat(error instanceof Error ? error.message : "Password gagal diperbarui");
    } finally {
      setProses(false);
    }
  }

  const tipeSandi = lihatSandi ? "text" : "password";

  // Portal ke body: header modul memakai blur/transform yang membuat
  // position:fixed terjebak. Event tetap dihentikan agar tidak men-toggle
  // dropdown profil (event React tetap merambat lewat portal).
  return createPortal(
    <div
      className={styles.latar}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && !proses) onTutup();
      }}
    >
      <section className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="akun-saya-judul">
        <header className={styles.kepala}>
          <div>
            <h2 id="akun-saya-judul">Akun Saya</h2>
            <p>{role ? formatRole(role) : "Kelola profil dan keamanan akun Anda."}</p>
          </div>
          <button type="button" className={styles.tutup} onClick={onTutup} disabled={proses} aria-label="Tutup">
            <X aria-hidden="true" />
          </button>
        </header>

        <div className={styles.tabs} role="tablist">
          <button type="button" role="tab" aria-selected={tab === "profil"} className={tab === "profil" ? styles.tabAktif : styles.tab} onClick={() => gantiTab("profil")}>
            <UserCog aria-hidden="true" /> Profil
          </button>
          <button type="button" role="tab" aria-selected={tab === "password"} className={tab === "password" ? styles.tabAktif : styles.tab} onClick={() => gantiTab("password")}>
            <KeyRound aria-hidden="true" /> Password
          </button>
        </div>

        {tab === "profil" ? (
          <form className={styles.isi} onSubmit={simpanProfil}>
            <label className={styles.medan}>
              <span>Nama</span>
              <input value={profil.name} onChange={(e) => setProfil({ ...profil, name: e.target.value })} required minLength={2} maxLength={100} disabled={memuat} />
            </label>
            <label className={styles.medan}>
              <span>Username</span>
              <input value={profil.username} onChange={(e) => setProfil({ ...profil, username: e.target.value })} required minLength={3} maxLength={50} autoComplete="username" disabled={memuat} />
            </label>
            <div className={styles.duaKolom}>
              <label className={styles.medan}>
                <span>Email</span>
                <input type="email" value={profil.email} onChange={(e) => setProfil({ ...profil, email: e.target.value })} placeholder="nama@contoh.com" maxLength={150} autoComplete="email" disabled={memuat} />
              </label>
              <label className={styles.medan}>
                <span>Nomor telepon / WA</span>
                <input type="tel" inputMode="tel" value={profil.phoneNumber} onChange={(e) => setProfil({ ...profil, phoneNumber: e.target.value })} placeholder="08xxxxxxxxxx" maxLength={20} autoComplete="tel" disabled={memuat} />
              </label>
            </div>
            <p className={styles.catatan}>Nomor telepon dipakai untuk notifikasi WhatsApp. Kosongkan bila tidak ingin diisi.</p>

            {galat && <div className={styles.galat}>{galat}</div>}
            {sukses && <div className={styles.sukses}>{sukses}</div>}

            <footer className={styles.kaki}>
              <button type="button" className={styles.tombolSekunder} onClick={onTutup} disabled={proses}>Tutup</button>
              <button type="submit" className={styles.tombol} disabled={proses || memuat}>
                {proses ? <RefreshCw className={styles.putar} aria-hidden="true" /> : <Save aria-hidden="true" />}
                {proses ? "Menyimpan..." : "Simpan profil"}
              </button>
            </footer>
          </form>
        ) : (
          <form className={styles.isi} onSubmit={simpanSandi}>
            <label className={styles.medan}>
              <span>Password lama</span>
              <input type={tipeSandi} value={sandi.currentPassword} onChange={(e) => setSandi({ ...sandi, currentPassword: e.target.value })} required autoComplete="current-password" />
            </label>
            <label className={styles.medan}>
              <span>Password baru (min. 8 karakter)</span>
              <input type={tipeSandi} value={sandi.newPassword} onChange={(e) => setSandi({ ...sandi, newPassword: e.target.value })} required minLength={8} autoComplete="new-password" />
            </label>
            <label className={styles.medan}>
              <span>Ulangi password baru</span>
              <input type={tipeSandi} value={sandi.confirmPassword} onChange={(e) => setSandi({ ...sandi, confirmPassword: e.target.value })} required minLength={8} autoComplete="new-password" />
            </label>
            <button type="button" className={styles.lihat} onClick={() => setLihatSandi((v) => !v)}>
              {lihatSandi ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              {lihatSandi ? "Sembunyikan password" : "Tampilkan password"}
            </button>

            {galat && <div className={styles.galat}>{galat}</div>}
            {sukses && <div className={styles.sukses}>{sukses}</div>}

            <footer className={styles.kaki}>
              <button type="button" className={styles.tombolSekunder} onClick={onTutup} disabled={proses}>Tutup</button>
              <button type="submit" className={styles.tombol} disabled={proses}>
                {proses ? <RefreshCw className={styles.putar} aria-hidden="true" /> : <KeyRound aria-hidden="true" />}
                {proses ? "Menyimpan..." : "Ganti password"}
              </button>
            </footer>
          </form>
        )}
      </section>
    </div>,
    document.body,
  );
}
