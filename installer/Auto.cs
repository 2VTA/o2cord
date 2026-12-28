using System.Diagnostics;

// Opened on a PC with no o2cord in any Discord, the installer asks nothing: after a short countdown it puts o2cord into
// the Discord that is open, restarts it and closes. With o2cord already there, the window with every action stays.
sealed partial class InstallerForm
{
    // Phoenix's o2cord files stay after somebody goes back to the classic app, so they only count while Phoenix is in use.
    private bool HasO2cord() =>
        variants.Any(variant => FindTarget(variant)?.IsPatched == true)
        || (HasPhoenix && File.Exists(PhoenixStarter) && (StableOpensPhoenix() || (FindPhoenix() is { } phoenix && IsRunning(phoenix))));

    // The classic app and Phoenix are both Discord.exe under one folder, so the path tells them apart.
    private static bool IsRunning(InstallTarget target)
    {
        var root = target.Root.TrimEnd('\\') + "\\";
        return Process.GetProcessesByName(target.Variant.ProcessName).Any(process =>
        {
            using (process)
            {
                try
                {
                    var path = process.MainModule?.FileName;
                    return path is not null
                        && path.StartsWith(root, StringComparison.OrdinalIgnoreCase)
                        && path.IndexOf("\\phoenix-", StringComparison.OrdinalIgnoreCase) >= 0 == (target.Variant == Phoenix);
                }
                catch { return false; /* elevated or another user's */ }
            }
        });
    }

    private static bool StableOpensPhoenix()
    {
        try
        {
            var settings = File.ReadAllText(Path.Combine(LocalAppData(), "Discord", "launcher_settings.toml"));
            return System.Text.RegularExpressions.Regex.IsMatch(settings, "distribution\\s*=\\s*\"phoenix\"");
        }
        catch { return false; }
    }

    // Every Discord that is open; with none open, the only one installed. Empty means the choice isn't obvious.
    private List<InstallTarget> AutoTargets()
    {
        var installed = variants.Select(FindTarget).OfType<InstallTarget>().ToList();
        var phoenix = HasPhoenix ? FindPhoenix() : null;

        var open = installed.Where(IsRunning).ToList();
        if (phoenix is not null && IsRunning(phoenix)) open.Add(phoenix);
        if (open.Count > 0) return open;

        if (installed.Count != 1) return new();
        if (phoenix is not null && installed[0].Variant.DisplayName == "Stable" && StableOpensPhoenix()) return new() { phoenix };
        return installed;
    }

    // A newer installer comes first; then the automatic install, when this PC has no o2cord.
    private async void Open(bool justUpdated)
    {
        _ = ClearOldCopy(justUpdated);
        if (!justUpdated)
        {
            ToggleButtons(false);
            var replaced = await UpdateSelf();
            if (replaced)
            {
                Close();
                return;
            }
            ToggleButtons(true);
        }
        RunAuto();
    }

    private async void RunAuto()
    {
        try
        {
            if (HasO2cord()) return;
            var targets = AutoTargets();
            if (targets.Count == 0)
            {
                Log("pick your discord, then press Install.");
                return;
            }

            var names = string.Join(" + ", targets.Select(target => target.Variant.DisplayName));
            if (!CrtDialog.Countdown(this, "install",
                    $"o2cord goes into Discord {names}.\n\nDiscord closes and opens again by itself. A voice call will drop.", "Install now", "Cancel", 8))
            {
                Log("automatic install cancelled.");
                return;
            }

            ToggleButtons(false);
            foreach (var target in targets)
                await Task.Run(() => Install(target, false));
            RefreshTargets();

            CrtDialog.Countdown(this, "done", $"o2cord is in Discord {names}.\n\nOpen this file again to update or remove it.", "Close", null, 10);
            Close();
        }
        catch (Exception ex)
        {
            Log(ex.ToString());
            ToggleButtons(true);
            CrtDialog.Show(this, "error", ex.Message + $"\n\ninstaller log:\n{logPath}", alert: true);
        }
        finally
        {
            if (!IsDisposed) ToggleButtons(true);
        }
    }
}
