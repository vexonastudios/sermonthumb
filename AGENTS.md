<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Running the Electron App
When the user asks to open or start the Electron application, the standard background shell cannot show the GUI on the interactive desktop.
To bypass this and run it visibly on the user's screen, ALWAYS use the Windows Task Scheduler interactive execution strategy:
1. `schtasks /create /tn "LaunchThumbGen" /tr "c:\Projects\apps\youtube-thumbnail-creator\launch.bat" /sc once /st 00:00 /it /ru "%USERNAME%" /f`
2. `schtasks /run /tn "LaunchThumbGen"`
3. `schtasks /delete /tn "LaunchThumbGen" /f`
