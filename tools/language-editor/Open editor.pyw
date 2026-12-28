"""Double-click to open this checkout's local editor on Windows."""
import sys
import editor

sys.argv.append("--open")
editor.main()
