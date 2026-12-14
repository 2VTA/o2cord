using System.Diagnostics;
using System.IO.Compression;

// o2cord for Phoenix, Discord's new app. Nothing of Discord's own files is changed: o2cord gets its own folder and its own
// shortcut. While it runs, o2cord also points Discord's shortcuts and its "open with Windows" entry at OpenDiscord (see
// start_points.rs in the Phoenix source), so Discord always opens with it. Uninstalling points them back.
sealed partial class InstallerForm
{
    private static readonly DiscordVariant Phoenix = new("Phoenix", "Discord", "Discord");
    private static readonly bool HasPhoenix = typeof(InstallerForm).Assembly.GetManifestResourceNames().Contains("phoenix.zip");
    private static string PhoenixDir => Path.Combine(LocalAppData(), "o2cord", "phoenix");
    private static string PhoenixStarter => Path.Combine(PhoenixDir, "o2cord-phoenix.exe");
    private static string OpenDiscord => Path.Combine(LocalAppData(), "o2cord", "open-discord.exe");
    private static string PhoenixPlugins => Path.Combine(LocalAppData(), "Discord", "phoenix", "o2cord", "plugins");

    private static IEnumerable<string> PhoenixShortcuts => new[] { Environment.SpecialFolder.DesktopDirectory, Environment.SpecialFolder.Programs }
        .Select(Environment.GetFolderPath).Where(dir => dir.Length > 0).Select(dir => Path.Combine(dir, "o2cord Phoenix.lnk"));

    private static InstallTarget? FindPhoenix()
    {
        var root = Path.Combine(LocalAppData(), "Discord");
        if (!Directory.Exists(root)) return null;
        var newest = Directory.GetDirectories(root, "phoenix-*")
            .Where(dir => File.Exists(Path.Combine(dir, "Discord.exe")))
            .OrderByDescending(dir => Version.TryParse(Path.GetFileName(dir).Substring("phoenix-".Length), out var version) ? version : new Version(0, 0))
            .FirstOrDefault();
        return newest is null ? null : new InstallTarget(Phoenix, root, newest, newest, Path.Combine(newest, "Discord.exe"), File.Exists(PhoenixStarter));
    }

    private void InstallPhoenix(InstallTarget target)
    {
        Log("Installing o2cord for Phoenix...");
        Log($"Target app: {target.LatestApp}");
        CloseDiscord(target);

        using var stream = typeof(InstallerForm).Assembly.GetManifestResourceStream("phoenix.zip")
            ?? throw new InvalidOperationException("This installer was built without the Phoenix files.");
        using var archive = new ZipArchive(stream, ZipArchiveMode.Read);
        Directory.CreateDirectory(PhoenixDir);
        Directory.CreateDirectory(PhoenixPlugins);
        foreach (var entry in archive.Entries.Where(entry => entry.Name.Length > 0))
        {
            var plugin = entry.FullName.Replace('\\', '/').StartsWith("plugins/", StringComparison.Ordinal);
            // Only file names are used, so nothing can land outside the two folders.
            var destination = Path.Combine(plugin ? PhoenixPlugins : PhoenixDir, entry.Name);
            Retry(() => entry.ExtractToFile(destination, true), $"Writing {entry.Name}");
        }
        if (!File.Exists(PhoenixStarter) || !File.Exists(Path.Combine(PhoenixDir, "o2cord.dll")))
            throw new InvalidOperationException("The o2cord files for Phoenix were not written. An antivirus may have removed them.");

        foreach (var shortcut in PhoenixShortcuts)
        {
            try { MakeShortcut(shortcut, PhoenixStarter); }
            catch (Exception ex) { Log($"No shortcut at {shortcut}: {ex.Message}"); }
        }
        Log("Starting Phoenix with o2cord...");
        Process.Start(new ProcessStartInfo { FileName = PhoenixStarter, Arguments = "--channel stable", WorkingDirectory = PhoenixDir, UseShellExecute = false });
        Log("Phoenix installed. From now on Discord's own icon opens it with o2cord.");
    }

    private void UninstallPhoenix(InstallTarget target)
    {
        Log("Removing o2cord from Phoenix...");
        CloseDiscord(target);
        foreach (var shortcut in PhoenixShortcuts) File.Delete(shortcut);
        // Should this fail, open-discord.exe stays, which opens plain Discord once o2cord is gone.
        try { RestoreDiscordStart(); }
        catch (Exception ex) { Log($"Discord's shortcuts were left as they are: {ex.Message}"); }
        Retry(() => DeleteDirectory(PhoenixDir), "Removing the o2cord files");
        Log("Phoenix is plain Discord again. Your plugin settings are kept.");
        Process.Start(new ProcessStartInfo { FileName = target.Executable, WorkingDirectory = target.LatestApp, UseShellExecute = false });
    }

    private static void RestoreDiscordStart()
    {
        var channels = new[] { ("stable", "Discord"), ("ptb", "DiscordPTB"), ("canary", "DiscordCanary") };
        var programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
        var pinned = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), @"Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar");
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell") ?? throw new InvalidOperationException("Windows Script Host is off"))!;
        foreach (var file in new[] { programs, Path.Combine(programs, "Discord Inc"), Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), pinned }
            .Where(Directory.Exists).SelectMany(dir => Directory.GetFiles(dir, "*.lnk")))
        {
            var shortcut = shell.CreateShortcut(file);
            if (!string.Equals((string)shortcut.TargetPath, OpenDiscord, StringComparison.OrdinalIgnoreCase)) continue;
            var name = channels.FirstOrDefault(one => ((string)shortcut.Arguments).EndsWith(one.Item1, StringComparison.Ordinal)).Item2 ?? "Discord";
            shortcut.TargetPath = Path.Combine(LocalAppData(), name, name + ".exe");
            shortcut.Arguments = $"--processStart {name}.exe";
            shortcut.Save();
        }
        using (var run = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
        {
            foreach (var (_, name) in channels)
                if (run?.GetValue(name) is string line && line.IndexOf(OpenDiscord, StringComparison.OrdinalIgnoreCase) >= 0)
                    run.SetValue(name, $"\"{Path.Combine(LocalAppData(), name, name + ".exe")}\" --processStart {name}.exe --process-start-args \"--start-inactive\"");
        }
        File.Delete(OpenDiscord);
    }

    private static void MakeShortcut(string path, string program)
    {
        var type = Type.GetTypeFromProgID("WScript.Shell") ?? throw new InvalidOperationException("Windows Script Host is off");
        dynamic shell = Activator.CreateInstance(type)!;
        var shortcut = shell.CreateShortcut(path);
        shortcut.TargetPath = program;
        shortcut.Arguments = "--channel stable";
        shortcut.WorkingDirectory = Path.GetDirectoryName(program);
        shortcut.Description = "Discord Phoenix with o2cord";
        shortcut.Save();
    }
}
