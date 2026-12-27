import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { ExtensionConfig } from '../extension/types';

interface InstallGuideViewProps {
  config: ExtensionConfig;
  onImportConfig: (cfg: ExtensionConfig) => void;
  onDownloadZip: () => void;
}

const STEPS = [
  {
    number: '01',
    title: 'Download and unzip the extension folder',
    body: 'Click Download .zip in the top bar, then extract cadence-edge-extension.zip to a permanent folder on your computer. Keep the folder intact while using the add-on.',
  },
  {
    number: '02',
    title: 'Open Microsoft Edge Extensions',
    body: 'In a new Edge tab, navigate to edge://extensions and toggle Developer mode on in the bottom-left sidebar.',
  },
  {
    number: '03',
    title: 'Load the unpacked add-on',
    body: 'Click Load unpacked and select the extracted cadence-edge-extension folder (the directory containing manifest.json and icons/).',
  },
  {
    number: '04',
    title: 'Pin and start in Dry-Run mode',
    body: 'Pin Cadence from Edge’s toolbar puzzle menu, open instagram.com, and keep Dry-run mode checked on your first pass so you can inspect the curved cursor trail and target outlines without clicking.',
  },
  {
    number: '05',
    title: 'Use Escape for instant stop',
    body: 'Press Esc on any Instagram tab to halt automation immediately, hide the virtual pointer overlay, and record the stop in your activity log.',
  },
];

export function InstallGuideView({ config, onImportConfig, onDownloadZip }: InstallGuideViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cadence-config.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setStatusMsg('Exported cadence-config.json');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Partial<ExtensionConfig>;
      onImportConfig({ ...config, ...parsed });
      setStatusMsg(`Imported settings from ${file.name}`);
    } catch {
      setStatusMsg('Could not parse JSON configuration file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
          Sideloading Cadence in Microsoft Edge
        </h1>
        <p className="text-[14.5px] text-[#4B5563] mt-1.5">
          The downloaded archive is a complete Manifest V3 extension with generated PNG icons, service worker, popup,
          options page, and content script ready to load unpacked.
        </p>
      </div>

      {/* Step-by-step guide */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl divide-y divide-[#ECEEF2]">
        {STEPS.map((step) => (
          <div key={step.number} className="p-5 sm:p-6 flex gap-5">
            <span className="font-mono text-sm font-semibold text-[#0F62FE] tabular-nums shrink-0 pt-0.5">
              {step.number}.
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-[#111827]">{step.title}</h2>
              <p className="text-sm text-[#4B5563] mt-1 leading-relaxed">{step.body}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Backup / restore & download */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6">
          <h3 className="text-[15px] font-semibold text-[#111827]">Config Backup &amp; Sharing</h3>
          <p className="text-xs text-[#6B7280] mt-1 mb-4">
            Save your current pacing delays, cursor curve parameters, and skip list as a JSON file.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111827] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111827] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>
          {statusMsg && <div className="text-xs text-[#15803D] mt-3">{statusMsg}</div>}
        </div>

        <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-[15px] font-semibold text-[#111827]">Ready to install?</h3>
            <p className="text-xs text-[#6B7280] mt-1 mb-4">
              Generates a fresh Manifest V3 package with your current delays, cursor settings, and icons baked in.
            </p>
          </div>
          <button
            type="button"
            onClick={onDownloadZip}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F62FE] rounded-md hover:bg-[#0353E9] transition-colors whitespace-nowrap self-start"
          >
            <Download className="w-4 h-4" />
            Download Extension (.zip)
          </button>
        </div>
      </div>

      {/* Honest Limitations & Risk Notice */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6 text-sm text-[#4B5563] leading-relaxed space-y-2">
        <h3 className="text-[15px] font-semibold text-[#111827]">Account Safety &amp; Browser Constraints</h3>
        <p>
          No delay pattern or mouse trail can eliminate the risk of temporary action blocks or account restrictions.
          Instagram prohibits automated liking and following in its Terms of Service, and all synthetic DOM events
          dispatched by browser extensions carry <code className="text-[#111827]">event.isTrusted === false</code>.
        </p>
        <p>
          Keep daily caps conservative, enable micro-breaks and action-block circuit breakers, avoid running multiple
          tabs simultaneously, and inspect the generated source code in the Extension Code tab before installing.
        </p>
      </div>
    </div>
  );
}
