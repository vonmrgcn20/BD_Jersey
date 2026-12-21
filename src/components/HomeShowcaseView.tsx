import React, { useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  QrCode,
  ShieldCheck,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { PublicAsset, SummaryStats, WorkspaceSettings } from '../types';
import { formatPHP } from '../utils/calculations';

interface HomeShowcaseViewProps {
  summary: SummaryStats;
  settings: WorkspaceSettings;
  gcashQr: PublicAsset | null;
  isPublicTallyLive: boolean;
  isAdminUser: boolean;
  onNavigateTally: () => void;
  onNavigateSubmitPayment: () => void;
  onNavigateSettings: () => void;
}

interface JerseyDesign {
  id: string;
  name: string;
  subtitle: string;
  tag: string;
  image: string;
  bgClass: string;
}

const JERSEY_DESIGNS: JerseyDesign[] = [
  {
    id: 'black-main',
    name: 'Black (Main Shirt)',
    subtitle: 'Short sleeve full-sublimation · Dragon scale pattern',
    tag: 'Primary',
    image: '/assets/aistudio/BLACK__MAIN_SHIRT__89ffc0f4.png',
    bgClass: 'bg-[#9CA3AF]',
  },
  {
    id: 'white-libero',
    name: 'White (Libero)',
    subtitle: 'Light contrast short sleeve · Back emblem watermark',
    tag: 'Libero / Alt',
    image: '/assets/aistudio/WHITE__LIBERO__43e10602.png',
    bgClass: 'bg-[#A1A1AA]',
  },
  {
    id: 'black-sando',
    name: 'Black (Sando)',
    subtitle: 'Sleeveless basketball cut · Side charcoal panels',
    tag: 'Basketball',
    image: '/assets/aistudio/SANDO_d2ae1837.jpg',
    bgClass: 'bg-[#D4D4D8]',
  },
];

export const HomeShowcaseView: React.FC<HomeShowcaseViewProps> = ({
  summary,
  settings,
  gcashQr,
  isPublicTallyLive,
  isAdminUser,
  onNavigateTally,
  onNavigateSubmitPayment,
  onNavigateSettings,
}) => {
  const [lightbox, setLightbox] = useState<{ src: string; title: string } | null>(
    null
  );

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1D4ED8]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>STI College Santa Rosa · Black Dragons · Transparent Payment Ledger</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Official {settings.eventTitle} Jersey Lineup
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Inspect the front and back designs below, send your payment via GCash InstaPay, and upload your receipt to be recorded in the live tally. Every player can view the full collection tally in real time.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onNavigateSubmitPayment}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              Submit Payment Receipt
            </button>
            <button
              type="button"
              onClick={onNavigateTally}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <ClipboardList className="w-4 h-4" />
              View Live Payment Tally
            </button>
          </div>
        </div>

        {/* Unit Pricing Block */}
        <div className="bg-[#F7F8FA] border border-slate-200 rounded-lg px-5 py-4 shrink-0 min-w-[220px] space-y-1.5">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Official Pricing
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatPHP(settings.jerseyPrice + settings.siglakasFee)}
            </span>
            <span className="text-xs font-medium text-slate-500">/ pc</span>
          </div>
          <p className="text-[11px] text-slate-500 leading-snug pt-0.5">
            Available in sizes XS – 3XL.
          </p>
        </div>
      </section>

      {/* Jersey Design Gallery */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Jersey Designs (Click any card to zoom)
          </h3>
          <span className="text-xs text-slate-500">
            Sizes available: XS – 3XL
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {JERSEY_DESIGNS.map((jersey) => (
            <button
              key={jersey.id}
              type="button"
              onClick={() =>
                setLightbox({ src: jersey.image, title: jersey.name })
              }
              className="group text-left bg-white border border-slate-200 rounded-lg overflow-hidden hover:border-slate-300 transition-colors cursor-pointer flex flex-col"
            >
              <div
                className={`relative aspect-[4/3] w-full ${jersey.bgClass} overflow-hidden flex items-center justify-center`}
              >
                <img
                  src={jersey.image}
                  alt={jersey.name}
                  className="w-full h-full object-contain p-2 transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-800 bg-white/90 rounded-md opacity-90 group-hover:opacity-100">
                  <ZoomIn className="w-3 h-3" />
                  Zoom
                </span>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-1.5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">
                      {jersey.name}
                    </h4>
                    <span className="text-[11px] font-medium text-slate-500">
                      {jersey.tag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    {jersey.subtitle}
                  </p>
                </div>
                <div className="pt-2 text-xs font-mono tabular-nums font-semibold text-[#1D4ED8]">
                  {formatPHP(settings.jerseyPrice + settings.siglakasFee)} / pc
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Live Transparency Strip + GCash QR Payment Band */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Transparency Progress */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Live Collection Transparency
              </h3>
              <span className="text-[11px] font-medium text-slate-500">
                {isPublicTallyLive ? 'Live Cloud Tally' : 'Snapshot Preview'}
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Only the organizer can verify receipts and update Paid or Partial statuses. Everyone can audit every order and total collected below.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-slate-100">
            <div>
              <div className="text-[11px] text-slate-500">Total Jerseys</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {summary.totalJerseys}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Total Due</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {formatPHP(summary.totalDue)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Collected</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-emerald-700 mt-0.5">
                {formatPHP(summary.totalPaid)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Remaining</div>
              <div className="text-lg font-semibold font-mono tabular-nums text-red-700 mt-0.5">
                {formatPHP(summary.totalBalance)}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">Collection Progress</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                {summary.collectionPct.toFixed(1)}% paid ({summary.paidCount + summary.overpaidCount} paid · {summary.partialCount} partial)
              </span>
            </div>
            <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-transform origin-left"
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, summary.collectionPct / 100))})`,
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-500">
              {summary.totalRows} total rows tracked across all sports &amp; pasabay orders
            </span>
            <button
              type="button"
              onClick={onNavigateTally}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Open Full Audit Tally
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {/* GCash QR Card */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#1D4ED8]" />
              <h3 className="text-sm font-semibold text-slate-900">
                {gcashQr?.label || 'Official GCash Payment QR'}
              </h3>
            </div>
            {isAdminUser && (
              <button
                type="button"
                onClick={onNavigateSettings}
                className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                {gcashQr ? 'Update QR' : 'Upload QR'}
              </button>
            )}
          </div>

          {gcashQr?.dataUrl ? (
            <button
              type="button"
              onClick={() =>
                setLightbox({
                  src: gcashQr.dataUrl,
                  title: gcashQr.label || 'GCash InstaPay QR',
                })
              }
              className="mx-auto w-full max-w-[230px] rounded-md overflow-hidden border border-slate-200 cursor-pointer hover:opacity-95 transition-opacity"
            >
              <img
                src={gcashQr.dataUrl}
                alt={gcashQr.label || 'GCash Payment QR'}
                className="w-full h-auto block"
              />
            </button>
          ) : (
            <div className="flex-1 min-h-[160px] bg-[#F7F8FA] border border-dashed border-slate-300 rounded-md flex flex-col items-center justify-center p-5 text-center gap-2">
              <QrCode className="w-8 h-8 text-slate-400" />
              <p className="text-xs text-slate-600">
                {isAdminUser
                  ? 'Upload your GCash InstaPay QR image in Settings so players can scan it here.'
                  : 'GCash QR code will appear here once uploaded by the organizer.'}
              </p>
              {isAdminUser && (
                <button
                  type="button"
                  onClick={onNavigateSettings}
                  className="mt-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                >
                  Upload QR in Settings
                </button>
              )}
            </div>
          )}

          {settings.paymentInstructions && (
            <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
              {settings.paymentInstructions}
            </p>
          )}

          <button
            type="button"
            onClick={onNavigateSubmitPayment}
            className="w-full inline-flex items-center justify-center gap-2 h-9 px-4 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Already Paid? Upload Receipt
          </button>
        </section>
      </div>

      {/* Image Zoom Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-white rounded-lg overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">
                {lightbox.title}
              </span>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
                aria-label="Close zoom view"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-[#E5E7EB] flex items-center justify-center p-3 max-h-[82vh] overflow-auto">
              <img
                src={lightbox.src}
                alt={lightbox.title}
                className="max-h-[75vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
