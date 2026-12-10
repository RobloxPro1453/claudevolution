//! {{title}}: entry point. The library (lib.rs) builds the window; this file only starts it.
// No console window behind the app in a release build (double-click starts only the window).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    {{crate}}_lib::run()
}
