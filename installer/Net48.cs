// The installer runs on the .NET that comes with Windows 10 and 11, so it stays small and needs nothing installed.
// These few helpers are what newer .NET has and that one doesn't.
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace System.Runtime.CompilerServices
{
    internal static class IsExternalInit { }
}

static class Net48
{
    [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)]
    private static extern int SetWindowTheme(IntPtr window, string name, string? ids);

    /// Windows' own dark scroll bar instead of the white one.
    public static void DarkScroll(Control control) => SetWindowTheme(control.Handle, "DarkMode_Explorer", null);

    /// Puts `from` in the place of `to`, which is never missing in between.
    public static void MoveOver(string from, string to)
    {
        if (File.Exists(to)) File.Replace(from, to, null, true);
        else File.Move(from, to);
    }

    public static bool Contains(this string text, string part, StringComparison how) => text.IndexOf(part, how) >= 0;
}
