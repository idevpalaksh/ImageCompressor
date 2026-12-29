import { Dialog } from "../ui/Dialog";

export interface SpecsDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function SpecsDrawer({ open, onClose }: SpecsDrawerProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Specifications & Shortcuts"
      description="Engine capabilities, safety limits, and keyboard shortcuts for the Light Table."
      size="md"
    >
      <div className="space-y-6 text-sm">
        <div>
          <h3 className="font-mono text-[11px] font-medium tracking-wider text-fg-muted uppercase">
            Engine
          </h3>
          <dl className="mt-2 divide-y divide-border-subtle border-y border-border-subtle text-xs">
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-fg-secondary">Supported formats</dt>
              <dd className="font-mono text-fg-primary">JPEG, PNG, WebP</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-fg-secondary">Compression modes</dt>
              <dd className="font-mono text-fg-primary">Quality (1–100) · Target KB/MB</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-fg-secondary">File &amp; queue limits</dt>
              <dd className="font-mono text-fg-primary">50 MB/file · 50 files/queue</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-fg-secondary">Processing</dt>
              <dd className="font-mono text-fg-primary">100% local Canvas API</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <dt className="text-fg-secondary">Transparency</dt>
              <dd className="font-mono text-fg-primary">Preserved in PNG &amp; WebP</dd>
            </div>
          </dl>
        </div>

        <div>
          <h3 className="font-mono text-[11px] font-medium tracking-wider text-fg-muted uppercase">
            Keyboard Shortcuts
          </h3>
          <div className="mt-2 divide-y divide-border-subtle border-y border-border-subtle text-xs">
            <div className="flex items-center justify-between py-2">
              <span className="text-fg-secondary">Hold to view original</span>
              <kbd className="rounded-sm border border-border-strong bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-fg-primary">
                Space
              </kbd>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-fg-secondary">Previous / next frame</span>
              <span className="flex items-center gap-1">
                <kbd className="rounded-sm border border-border-strong bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-fg-primary">
                  ←
                </kbd>
                <kbd className="rounded-sm border border-border-strong bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-fg-primary">
                  →
                </kbd>
              </span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-fg-secondary">Toggle Loupe / Contact Sheet</span>
              <kbd className="rounded-sm border border-border-strong bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-fg-primary">
                G
              </kbd>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-fg-secondary">Toggle 3× optical loupe</span>
              <kbd className="rounded-sm border border-border-strong bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-fg-primary">
                Z
              </kbd>
            </div>
          </div>
        </div>

        <div>
          <h3 className="font-mono text-[11px] font-medium tracking-wider text-fg-muted uppercase">
            Ad Placement Policy
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-fg-secondary">
            Reserved ad slots sit strictly below the Light Table workbench and inside the editorial rail so ads never shift layout or obscure color and edge inspection.
          </p>
        </div>
      </div>
    </Dialog>
  );
}
