import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2 } from 'lucide-react';
import { BROWSER_META, ExtensionConfig, TargetBrowser } from '../extension/types';
import { ExtensionFile, generateExtensionFiles } from '../extension/generator';

interface CodeInspectorViewProps {
  config: ExtensionConfig;
  targetBrowser: TargetBrowser;
  onChangeBrowser: (target: TargetBrowser) => void;
}

const BROWSERS: TargetBrowser[] = ['edge', 'chrome', 'firefox'];

export function CodeInspectorView({
  config,
  targetBrowser,
  onChangeBrowser,
}: CodeInspectorViewProps) {
  const files = useMemo(
    () => generateExtensionFiles(config, targetBrowser),
    [config, targetBrowser]
  );
  const [selectedPath, setSelectedPath] = useState<string>('manifest.json');
  const [copied, setCopied] = useState(false);

  const activeFile: ExtensionFile =
    files.find((f) => f.path === selectedPath) ?? files[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.path;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const lines = useMemo(() => activeFile.content.split('\n'), [activeFile.content]);
  const meta = BROWSER_META[targetBrowser];

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-[#111827]">
            Manifest V3 Extension Source
          </h1>
          <p className="text-[14.5px] text-[#4B5563] mt-1.5">
            Previewing the <span className="font-medium text-[#111827]">{meta.label}</span> ({meta.engine}) build.
            Switch targets to compare <code className="text-[#111827]">manifest.json</code> and background script
            adaptations.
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

      <div className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#E4E7EC] rounded-xl overflow-hidden min-h-[560px]">
        {/* File List Sidebar */}
        <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-[#E4E7EC] bg-[#FAFBFD]">
          <div className="px-4 py-3 text-xs font-semibold text-[#4B5563] border-b border-[#E4E7EC]">
            {meta.shortLabel} Package ({files.length} files + 3 icons)
          </div>
          <nav className="p-2 space-y-0.5">
            {files.map((file) => {
              const active = file.path === activeFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left rounded-md text-[13px] transition-colors ${
                    active
                      ? 'bg-[#EFF6FF] text-[#0F62FE] font-medium'
                      : 'text-[#374151] hover:bg-[#F2F4F7]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span className="font-mono text-xs truncate">{file.path}</span>
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[#6B7280] shrink-0">
                    {(file.content.length / 1024).toFixed(1)}k
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Viewer Pane */}
        <div className="lg:col-span-9 flex flex-col min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-b border-[#E4E7EC] bg-white">
            <div className="min-w-0">
              <div className="font-mono text-sm font-semibold text-[#111827] truncate">{activeFile.path}</div>
              <div className="text-xs text-[#6B7280] mt-0.5">{activeFile.description}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownloadSingle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#D0D5DD] rounded-md hover:bg-[#F9FAFB] transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Save file
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto bg-[#0F172A] text-[#E2E8F0] p-4 max-h-[600px]">
            <pre className="text-[12.5px] leading-[1.6] font-mono">
              <code>
                {lines.map((line, idx) => (
                  <div key={idx} className="table-row">
                    <span className="table-cell select-none pr-4 text-right text-[#64748B] tabular-nums w-10">
                      {idx + 1}
                    </span>
                    <span className="table-cell whitespace-pre">{line || ' '}</span>
                  </div>
                ))}
              </code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
