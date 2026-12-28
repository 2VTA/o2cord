using System.Diagnostics;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

// The installer keeps itself current, so nobody has to download it twice. It only ever runs a file that was signed with
// o2cord's key: whoever could put another file on GitHub still couldn't sign it. tools\publish-installer.ps1 publishes.
sealed partial class InstallerForm
{
    private const string ReleaseUrl = "https://github.com/2VTA/o2cord/releases/latest/download/";
    private const string UpdateKeyModulus = "+B/GuXNE30eGUttbMrdzbHNixad8/5SQx0SMQjecFRgTjgDyuejiINK2BXQjxGPZklNbrOocf0kTszEtTtds27S77eUofnETY+RiOLD9wTukc19Dw0+EspJqno+rAH927Eo6pAzll7F61l+ALB9IkMxYrwKVdf/Hx7zAlwUwpKxrz3IbsKSaFEsid0TWvYxybuMmSn3cLxh81jNM7YifSotbGEDyhSfKcr+l9D/j8lKeOeo8SPpzgL6PdQqj3oR5AyyITJRN+MIXdhj0A/KEVcELuE0/p2dzM0jIlhaYgqUwn0w78vmIGR9vxI48Gb66v6OGr7D7Kv3j3Cw9k/kj1KNEtpN906oNX4IYTE94M2r7AxWjbxy9kbPm2rq6tJ+d1OZYeUM7oDT9KxPNborcwoAz8rymSBgoXkDKpqrajX6BG89ZG6mBgU3CfxOTXftrOEYjiCwFwEv5uDNsDShb/TX6BOg1sutdWDXbpLlyljip52lE4dhPLtE1nz0FWJch";

    private static string UpdateSource()
    {
#if UPDATE_TEST
        return Environment.GetEnvironmentVariable("O2_UPDATE_TEST_URL") ?? ReleaseUrl;
#else
        return ReleaseUrl;
#endif
    }

    private static string Field(string json, string name)
    {
        var found = Regex.Match(json, "\"" + name + "\"\\s*:\\s*\"([^\"]*)\"");
        return found.Success ? found.Groups[1].Value : throw new InvalidDataException($"installer.json has no {name}");
    }

    private static bool IsSigned(string version, string sha256, string signature)
    {
        using var rsa = new RSACng();
        rsa.ImportParameters(new RSAParameters { Modulus = Convert.FromBase64String(UpdateKeyModulus), Exponent = new byte[] { 1, 0, 1 } });
        return rsa.VerifyData(Encoding.UTF8.GetBytes(version + "\n" + sha256), Convert.FromBase64String(signature),
            HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
    }

    private static async Task ClearOldCopy(bool justUpdated)
    {
        // the one it replaced may still be closing
        if (justUpdated) await Task.Delay(3000);
        try { File.Delete(Application.ExecutablePath + ".old"); }
        catch { /* the next start gets it */ }
    }

    // True when a newer installer has been started and this one should close.
    private async Task<bool> UpdateSelf()
    {
        if (IsDebugBuild()) return false;
        var current = Application.ExecutablePath;
        try
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(90) };
            client.DefaultRequestHeaders.UserAgent.ParseAdd("o2cord-installer");

            string info;
            using (var quick = new System.Threading.CancellationTokenSource(TimeSpan.FromSeconds(6)))
            using (var answer = await client.GetAsync(UpdateSource() + "installer.json?t=" + DateTime.UtcNow.Ticks, quick.Token))
            {
                answer.EnsureSuccessStatusCode();
                info = await answer.Content.ReadAsStringAsync();
            }

            var version = Field(info, "version");
            if (new Version(version) <= new Version(AppVersion)) return false;
            var sha256 = Field(info, "sha256");
            if (!IsSigned(version, sha256, Field(info, "signature")))
            {
                Log("a newer installer is listed, but it isn't signed by o2cord. Keeping this one.");
                return false;
            }

            Log($"Updating this installer to {version}...");
            var bytes = await client.GetByteArrayAsync(UpdateSource() + "o2cord-Installer-Public.exe?v=" + version);
            using (var hasher = SHA256.Create())
                if (!string.Equals(BitConverter.ToString(hasher.ComputeHash(bytes)).Replace("-", ""), sha256, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("the download doesn't match what was signed");

            var fresh = TakePlaceOf(current, bytes);
            Process.Start(new ProcessStartInfo { FileName = fresh, Arguments = "--updated", UseShellExecute = false });
            return true;
        }
        catch (Exception ex)
        {
            var why = ex is OperationCanceledException ? "GitHub didn't answer in time" : ex.Message;
            Log($"Couldn't check for a newer installer ({why}).");
            return false;
        }
    }

    // Puts the new exe where the old one is (Windows lets a running exe be renamed). Where that folder can't be written,
    // the new one runs from o2cord's own folder instead.
    private static string TakePlaceOf(string current, byte[] bytes)
    {
        try
        {
            File.WriteAllBytes(current + ".new", bytes);
            File.Delete(current + ".old");
            File.Move(current, current + ".old");
            try { File.Move(current + ".new", current); }
            catch
            {
                File.Move(current + ".old", current);
                throw;
            }
            return current;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            try { File.Delete(current + ".new"); } catch { }
            var folder = Path.Combine(LocalAppData(), "o2cord", "installer-update");
            Directory.CreateDirectory(folder);
            var other = Path.Combine(folder, "o2cord-Installer-Public.exe");
            File.WriteAllBytes(other, bytes);
            return other;
        }
    }
}
