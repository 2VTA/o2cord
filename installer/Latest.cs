using System.Net;
using System.Net.Http;
using System.Text.RegularExpressions;

// The newest o2cord, whatever the age of this exe: the files inside it are only the fallback for a PC that can't reach
// GitHub. Same address and same four files as o2cord's own updater.
sealed partial class InstallerForm
{
    private const string ManifestUrl = "https://raw.githubusercontent.com/2VTA/o2cord/main/update-package/public/manifest.json";
    private const string FilesUrl = "https://raw.githubusercontent.com/2VTA/o2cord/main/update-package/public/files/";
    private static readonly string[] LatestFiles = { "patcher.js", "preload.js", "renderer.js", "renderer.css" };

    private static string BundledVersion { get; } = VersionIn(ReadResource("manifest.json"));

    private static string ReadResource(string name)
    {
        using var stream = typeof(InstallerForm).Assembly.GetManifestResourceStream(name);
        if (stream is null) return "";
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    private static string VersionIn(string manifest)
    {
        var found = Regex.Match(manifest, "\"version\"\\s*:\\s*\"([0-9.]+)\"");
        return found.Success ? found.Groups[1].Value : "0.0.0";
    }

    /// Downloads the newest files when they are newer than the bundled ones. Null: use the bundled ones.
    private Dictionary<string, byte[]>? DownloadLatest(out string version)
    {
        version = BundledVersion;
        // The debug build carries private work: the public files must never replace it.
        if (IsDebugBuild()) return null;
        try
        {
            // Windows 10's .NET may still start with older protocols that GitHub refuses.
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            ServicePointManager.DefaultConnectionLimit = 8;
            Log("Looking for the newest o2cord...");
            using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("o2cord-installer");
            var ask = client.GetStringAsync(ManifestUrl + "?t=" + DateTime.UtcNow.Ticks);
            if (!ask.Wait(TimeSpan.FromSeconds(12))) throw new TimeoutException("GitHub didn't answer in time");
            var newest = VersionIn(ask.Result);
            if (new Version(newest) <= new Version(BundledVersion))
            {
                Log($"o2cord {BundledVersion} in this installer is the newest one.");
                return null;
            }

            Log($"Downloading o2cord {newest}...");
            var downloads = LatestFiles.ToDictionary(name => name, name => client.GetByteArrayAsync(FilesUrl + name + "?v=" + newest));
            if (!Task.WaitAll(downloads.Values.Cast<Task>().ToArray(), TimeSpan.FromSeconds(60)))
                throw new TimeoutException("the download took too long");
            var files = downloads.ToDictionary(entry => entry.Key, entry => entry.Value.Result);
            // All four or none: a half-updated o2cord wouldn't start.
            if (files["patcher.js"].Length < 10_000 || files["renderer.js"].Length < 1_000_000 || files["preload.js"].Length < 500)
                throw new InvalidDataException("the downloaded files are incomplete");
            version = newest;
            return files;
        }
        catch (Exception ex)
        {
            var why = ex is AggregateException many ? many.Flatten().InnerExceptions[0].Message : ex.Message;
            Log($"Couldn't download the newest files ({why}). Using o2cord {BundledVersion} from this installer;");
            Log("it updates itself the first time Discord starts.");
            version = BundledVersion;
            return null;
        }
    }
}
