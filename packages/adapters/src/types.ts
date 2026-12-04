import type {
  AdapterId,
  ButterflyManifest,
  DoctorReport,
  InstallMode,
  InstallProfile,
  InstallResult,
  InstallScope,
  RuntimePreference,
  UninstallResult,
} from "../../core/src/index.ts";

export interface AdapterContext {
  repoRoot: string;
  manifest: ButterflyManifest;
  scope: InstallScope;
  mode: InstallMode;
  profile: InstallProfile;
  destBase: string;
  dryRun: boolean;
  withHooks?: boolean;
  withMcp?: boolean;
  runtime?: RuntimePreference;
}

export interface AgentAdapter {
  id: AdapterId;
  aliases: string[];
  displayName: string;
  install(ctx: AdapterContext): InstallResult;
  uninstall(ctx: AdapterContext): UninstallResult;
  doctor(ctx: AdapterContext): DoctorReport;
}
