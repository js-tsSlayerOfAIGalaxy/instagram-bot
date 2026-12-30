import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { BROWSER_META, ExtensionConfig, TargetBrowser } from '../extension/types';

interface InstallGuideViewProps {
  config: ExtensionConfig;
  targetBrowser: TargetBrowser;
  onChangeBrowser: (target: TargetBrowser) => void;
  onImportConfig: (cfg: ExtensionConfig) => void;
  onDownloadZip: (target?: TargetBrowser) => void;
}

const BROWSERS: TargetBrowser[] = ['edge', 'chrome', 'firefox'];

function getStepsForBrowser(target: TargetBrowser) {
  const meta = BROWSER_META[target];
  if (target === 'firefox') {
    return [
      {
        number: '01',
        title: 'Download and extract the Firefox build',
        body: `Download ${meta.zipName} and extract it to a permanent folder. This build uses Gecko MV3 background scripts and browser_specific_settings.`,
      },
      {
        number: '02',
        title: 'Open Firefox Add-on Debugging',
        body: 'In a new Firefox tab, navigate to about:debugging#/runtime/this-firefox.',
      },
      {
        number: '03',
        title: 'Load Temporary Add-on',
        body: `Click Load Temporary Add-on… and select manifest.json inside the extracted ${meta.folderName} folder.`,
      },
      {
        number: '04',
        title: 'Pin and start in Dry-Run mode',
        body: 'Pin Cadence to the toolbar, open instagram.com, and keep Dry-run mode checked on your first pass to inspect cursor trails, auto-scroll, and target outlines.',
      },
      {
        number: '05',
        title: 'Permanent install note & instant stop',
        body: 'Temporary add-ons unload when Firefox restarts; for permanent install on Firefox Release, sign the package as an .xpi via addons.mozilla.org. Press Esc on any Instagram tab to stop immediately.',
      },
    ];
  }

  return [
    {
      number: '01',
      title: `Download and unzip the ${meta.shortLabel} build`,
      body: `Download ${meta.zipName} and extract it to a permanent folder on your computer. Keep the folder intact while using the extension.`,
    },
    {
      number: '02',
      title: `Open ${meta.label} Extensions`,
      body: `In a new ${meta.shortLabel} tab, navigate to ${meta.extensionsUrl} and toggle Developer mode on.`,
    },
    {
      number: '03',
      title: 'Load the unpacked extension',
      body: `Click Load unpacked and select the extracted ${meta.folderName} folder (the directory containing manifest.json and icons/).`,
    },
    {
      number: '04',
      title: 'Pin and start in Dry-Run mode',
      body: `Pin Cadence from ${meta.shortLabel}’s toolbar puzzle menu, open instagram.com, and keep Dry-run mode checked on your first pass so you can inspect curved cursor trails, auto-scroll, and highlights without clicking.`,
    },
    {
      number: '05',
      title: 'Use Escape for instant stop',
      body: 'Press Esc on any Instagram tab to halt automation immediately, hide the virtual pointer overlay, and record the stop in your activity log.',
    },
  ];
}

export function InstallGuideView({
  config,
  targetBrowser,
  onChangeBrowser,
  onImportConfig,
  onDownloadZip,
}: InstallGuideViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const meta = BROWSER_META[targetBrowser];
  const steps = getStepsForBrowser(targetBrowser);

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
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
            Installing Cadence in {meta.label}
          </h1>
          <p className="text-[14.5px] text-[#4B5563] mt-1.5">
            Select your browser to get tailored Manifest V3 packaging ({meta.engine}) with generated PNG icons and
            cross-browser <code className="text-[#111827]">browser</code>/<code className="text-[#111827]">chrome</code>{' '}
            API shims.
          </p>
        </div>

        <div className="flex items-center p-1 bg-[#ECEEF2] rounded-lg shrink-0 self-start md:self-auto">
          {BROWSERS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => onChangeBrowser(b)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                targetBrowser === b
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {BROWSER_META[b].shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Step-by-step guide */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl divide-y divide-[#ECEEF2]">
        {steps.map((step) => (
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

      {/* Browser Packages */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6">
        <h3 className="text-[15px] font-semibold text-[#111827]">Download Browser-Specific Packages</h3>
        <p className="text-xs text-[#6B7280] mt-1 mb-4">
          Each archive bakes in your current delays, cursor settings, auto-scroll rules, and browser-native MV3
          manifest.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {BROWSERS.map((b) => {
            const bm = BROWSER_META[b];
            const isSelected = targetBrowser === b;
            return (
              <button
                key={b}
                type="button"
                onClick={() => onDownloadZip(b)}
                className={`flex flex-col items-start gap-1 p-3.5 rounded-lg border text-left transition-colors ${
                  isSelected
                    ? 'bg-[#EFF6FF] border-[#0F62FE]/40 hover:bg-[#DBEAFE]/60'
                    : 'bg-white border-[#E4E7EC] hover:bg-[#F9FAFB]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111827]">
                  <Download className="w-3.5 h-3.5 text-[#0F62FE]" />
                  {bm.label}
                </span>
                <span className="text-[11.5px] text-[#6B7280] font-mono">{bm.engine}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Backup / restore */}
      <div className="bg-white border border-[#E4E7EC] rounded-xl p-5 sm:p-6">
        <h3 className="text-[15px] font-semibold text-[#111827]">Config Backup &amp; Sharing</h3>
        <p className="text-xs text-[#6B7280] mt-1 mb-4">
          Save your current pacing delays, cursor curve parameters, auto-scroll settings, and skip list as a JSON file.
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
          tabs simultaneously, and review the full feature documentation and baked settings in the README tab before installing.
        </p>
      </div>
    </div>
  );
}
