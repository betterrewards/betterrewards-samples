// Makes a prebuilt Android app ignore the MENU key: Maestro presses it to wake the screen, and in a
// development build it opens the React Native dev menu over the app. run-android.sh runs this
// after `expo prebuild`, in the app's folder, so the samples do not carry it.
import { readFileSync, writeFileSync } from "node:fs";

const file = "android/app/src/main/java/network/betterrewards/sample/expo/MainActivity.kt";
let activity = readFileSync(file, "utf8");

function replace(from, to) {
  if (!activity.includes(from)) throw new Error(`${file}: no "${from}"`);
  activity = activity.replace(from, to);
}

replace("import android.os.Bundle", "import android.os.Bundle\nimport android.view.KeyEvent");
// The dev menu wraps the window callback, which runs before Activity.dispatchKeyEvent. So consume
// the key first in the chain, at the decor view, and again around that wrapper, which is in place
// by onAttachedToWindow.
replace(
  "super.onCreate(null)",
  `super.onCreate(null)
    window.decorView.setOnKeyListener { _, keyCode, _ ->
      keyCode == KeyEvent.KEYCODE_MENU
    }`,
);
const end = activity.lastIndexOf("}");
activity = `${activity.slice(0, end)}
  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.keyCode == KeyEvent.KEYCODE_MENU) return true
    return super.dispatchKeyEvent(event)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val wrappedCallback = window.callback
    window.callback = object : android.view.Window.Callback by wrappedCallback {
      override fun dispatchKeyEvent(event: KeyEvent?): Boolean {
        if (event?.keyCode == KeyEvent.KEYCODE_MENU) return true
        return wrappedCallback.dispatchKeyEvent(event)
      }
    }
  }
${activity.slice(end)}`;
writeFileSync(file, activity);
