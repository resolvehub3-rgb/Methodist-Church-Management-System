import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Monitor,
} from 'lucide-react';

const APP_VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined)?.trim() || '1.0.0';
const RAW_INSTALLER_URL = (import.meta.env.VITE_WINDOWS_INSTALLER_URL as string | undefined)?.trim() || '';
const INSTALLER_FILE_SIZE = (import.meta.env.VITE_WINDOWS_INSTALLER_SIZE as string | undefined)?.trim() || '';

function getValidatedInstallerUrl(rawUrl: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function DownloadView() {
  const installerUrl = getValidatedInstallerUrl(RAW_INSTALLER_URL);
  const isInstallerPublished = Boolean(installerUrl);

  return (
    <div className="min-h-screen bg-[#F7F5FA] text-[#292333]">
      {/* Top branding bar */}
      <header className="sticky top-0 z-30 bg-[#35145E]/95 backdrop-blur-md text-white border-b border-white/10 shadow-[0_2px_10px_rgba(41,16,71,0.12)]">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
              alt="The Methodist Church Ghana"
              className="w-10 h-10 object-contain shrink-0"
            />
            <div className="min-w-0 leading-none">
              <div className="font-display text-sm sm:text-base font-bold tracking-[0.08em] truncate">
                NAZARETH CHURCH SYSTEM
              </div>
              <div className="text-[11px] text-[#D8C6EF] mt-1">
                Official Windows Desktop Application
              </div>
            </div>
          </div>

          <a
            href="/"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#E8BD43]" />
            <span>Back to Sign In</span>
          </a>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-10 sm:py-14 space-y-8">
        {/* Hero Card */}
        <section className="bg-white rounded-2xl border border-[#E8E4ED] shadow-sm overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
              <div className="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.14em] text-[#4D2380] uppercase">
                <Monitor className="w-4 h-4 text-[#D9A91F]" />
                <span>Desktop Release · Windows 10 / 11</span>
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#35145E] mt-3 leading-tight">
                NAZARETH CHURCH SYSTEM
              </h1>
              <p className="text-sm sm:text-base text-[#777381] mt-3 leading-relaxed">
                Manage members, ministries, attendance, giving, events, sermons, volunteers, and reports directly from your Windows desktop — securely synchronized with the live church database.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                {isInstallerPublished && installerUrl ? (
                  <a
                    href={installerUrl}
                    download="Nazareth-Church-System-Setup.exe"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-[#35145E] hover:bg-[#4D2380] text-white text-sm font-semibold transition-colors shadow-sm"
                  >
                    <Download className="w-4 h-4 text-[#E8BD43]" />
                    <span>Download for Windows</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-[#E8E4ED] text-[#5C5668] text-sm font-semibold cursor-not-allowed"
                  >
                    <Clock className="w-4 h-4" />
                    <span>Installer Pending Release</span>
                  </button>
                )}

                <span className="text-xs font-medium text-[#777381]">
                  {isInstallerPublished
                    ? `Nazareth-Church-System-Setup.exe${INSTALLER_FILE_SIZE ? ` · ${INSTALLER_FILE_SIZE}` : ''}`
                    : 'Not yet published — check back after the Windows build is released.'}
                </span>
              </div>

              {!isInstallerPublished && (
                <div className="mt-4 p-3.5 rounded-xl bg-[#FDF6E3] border border-[#F0D78C] text-xs text-[#6E530B] leading-relaxed">
                  <strong>Release notice:</strong> The Windows installer download button will activate automatically once <code className="font-semibold">Nazareth-Church-System-Setup.exe</code> is built and published via the repository&apos;s Windows release workflow. No placeholder download is provided.
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-[#35145E] text-white p-7 sm:p-9 flex flex-col justify-between relative overflow-hidden">
              <div className="flex items-center gap-3 relative z-10">
                <div className="bg-white rounded-2xl p-2 shadow-sm">
                  <img
                    src="/assets/aistudio/ABD54057-BE1F-4EFD-B664-687E21AFCF0B_L0_001-30_09_2024__00_08_21_44be3ad3.png"
                    alt="The Methodist Church Ghana"
                    className="w-12 h-12 object-contain"
                  />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#E8BD43] tracking-wider uppercase">
                    Installer Details
                  </div>
                  <div className="font-display font-bold text-lg">
                    Version {APP_VERSION}
                  </div>
                </div>
              </div>

              <dl className="mt-7 space-y-3.5 text-sm relative z-10">
                <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                  <dt className="text-[#D8C6EF]">Package</dt>
                  <dd className="font-semibold text-right">Nazareth-Church-System-Setup.exe</dd>
                </div>
                <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                  <dt className="text-[#D8C6EF]">Operating System</dt>
                  <dd className="font-semibold">Windows 10 / 11 (64-bit)</dd>
                </div>
                <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
                  <dt className="text-[#D8C6EF]">File Size</dt>
                  <dd className="font-semibold">
                    {INSTALLER_FILE_SIZE || 'Available upon release'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#D8C6EF]">Status</dt>
                  <dd className="font-semibold inline-flex items-center gap-1.5">
                    {isInstallerPublished ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-[#5CE1A1]" />
                        <span>Published</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-4 h-4 text-[#E8BD43]" />
                        <span>Pending Release</span>
                      </>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        <footer className="text-center text-xs text-[#777381] pb-4">
          Nazareth Church System · Authorized church administrators can sign in at{' '}
          <a href="/" className="font-semibold text-[#4D2380] hover:text-[#D9A91F]">
            nazos-one.vercel.app
          </a>
        </footer>
      </main>
    </div>
  );
}
