@echo off
rem claudevolution CLI launcher (Windows). Uses Node if installed, otherwise Deno.
rem Argument-passing limits of %* (audited with real cmd.exe; the generated .evrim\cv.cmd
rem differs from this file where noted below):
rem - No "call" before node/deno on purpose: call re-parses the line and expands % in the
rem   arguments a second time ("%34" arriving through a batch caller's call became "4").
rem   Direct callers (prompt, PowerShell, spawn) keep %34-style text intact.
rem - %NAME% is expanded by cmd.exe before this file runs (the interactive line, a batch
rem   caller's call, or PowerShell building the cmd /c line): a literal "%PATH%" cannot
rem   arrive through cv.cmd, and an expansion containing spaces splits into several
rem   arguments. Use cv.ps1 when a literal %NAME% must survive.
rem - %* re-emits the raw argument text, so unquoted & | < > ^ are re-parsed as cmd syntax
rem   on the launch line: %34->%39 unquoted redirects stdout into a file named %39. Quote
rem   such values: quoted & | < > arrive intact (a^ is unreliable through batch-to-batch calls).
rem - A cmd-quoted argument ending in a backslash ("C:\dir with space\") loses its closing
rem   quote to the C-runtime argv parse: pass such paths without the trailing backslash.
rem   A directory named with %NAME% (a defined variable) never reaches this file: cmd expands
rem   it while resolving the path. Spaces in %~dp0 are quoted and fine.
rem - If node/deno resolve to a .cmd/.bat shim they chain instead of returning here; this file
rem   has no post-processing to skip and their exit code still becomes the process exit code.
rem - "exit /b %errorlevel%" stays on its own line on purpose: %errorlevel% must be read
rem   after node/deno finish, and a bare "exit /b" appended with & on the launch line loses
rem   the code (probed: node exit 7 became 0). Unlike the generated .evrim\cv.cmd this file
rem   is therefore not protected against being rewritten mid-run; the package copy is replaced
rem   by claudevrim sync from outside, never by a run started from this file.
rem - setlocal below also disables delayed expansion: without it, a caller started with
rem   cmd /V:ON expands !NAME! in the arguments before node sees them.
setlocal DisableDelayedExpansion
where node >nul 2>nul
if not errorlevel 1 goto :node
where deno >nul 2>nul
if not errorlevel 1 goto :deno
echo claudevolution: Node ya da Deno bulunamadi. Birini kurun ve yeniden deneyin.
exit /b 127
:node
node "%~dp0cv.js" %*
exit /b %errorlevel%
:deno
deno run -A --quiet "%~dp0cv.js" %*
exit /b %errorlevel%
