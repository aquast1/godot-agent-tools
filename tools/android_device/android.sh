#!/bin/sh
# Deploys a debug build to a USB-connected Android device and drives it for testing. Run from the project folder:
#   sh addons/android_device/android.sh <command> [options]
#
#   devices                     list connected devices (adb devices -l)
#   deploy [--preset=Android]   export a debug APK with the project's export preset, install it, launch it
#   install                     install the last exported APK again, without exporting
#   launch                      start the app, or bring it back to the front; waits until it's running
#   stop                        force-stop the app
#   screenshot <file.png>       save what the device shows
#   away <seconds> [--cold]     press Home, wait, launch again (--cold force-stops it first, so it starts fresh)
#   user ls [dir]               list the app's user:// folder (debug builds only: uses run-as)
#   user cat <path>             print a user:// file
#   user push <local> <path>    copy a local file to user://<path>
#   user rm <path>              delete a user:// file
#   log [--clear]               print the Godot log (logcat tag godot) of the app's current run, or everything
#                               since the last clear when it isn't running; --clear empties the device's log
#
# Options for every command: --package=<id> (else the one the last deploy recorded). After a launch (deploy, launch,
# away) it waits --settle=<s> seconds (default 5), or with --ready=<text> until the app's log has a line containing
# <text> (up to 60 s): print such a line when your main scene is ready, since a first launch can take a while
# (shaders compile). With several devices, set ANDROID_SERIAL to pick one.
# Exit codes: 0 done, 1 failed (no device, export or install failed, adb error), 2 bad usage.
#
# adb and aapt2 come from ADB/ANDROID_HOME/ANDROID_SDK_ROOT, then the Android SDK set in Godot's editor settings
# (export/android/android_sdk_path), then the SDK's default install folder, then PATH.

STATE=.godot/android_device
APK="$STATE/debug.apk"
preset=Android
package=
settle=5
ready=
cold=
clear=
positional=

die() { echo "android_device: $*" >&2; exit 1; }
usage() { echo "android_device: $*" >&2; echo "usage: sh addons/android_device/android.sh <devices|deploy|install|launch|stop|screenshot|away|user|log> [options] (see the comment at the top of the script)" >&2; exit 2; }

for arg in "$@"; do
	case "$arg" in
		--preset=*) preset=${arg#--preset=} ;;
		--package=*) package=${arg#--package=} ;;
		--settle=*) settle=${arg#--settle=} ;;
		--ready=*) ready=${arg#--ready=} ;;
		--cold) cold=1 ;;
		--clear) clear=1 ;;
		--*) usage "unknown option $arg" ;;
		*) positional="$positional
$arg" ;;
	esac
done
# positional arguments, one per line (paths may contain spaces)
arg_n() { printf '%s\n' "$positional" | sed -n "$(($1 + 1))p"; }
command=$(arg_n 1)

[ -f project.godot ] || usage "run it from the project folder (no project.godot here)"

# --- Finding the SDK --------------------------------------------------------------------------------------------

has_exe() { [ -x "$1" ] || [ -x "$1.exe" ]; }

godot_sdk_setting() {
	for dir in "$HOME/.var/app/org.godotengine.Godot/config/godot" "${XDG_CONFIG_HOME:-$HOME/.config}/godot" \
			"$HOME/Library/Application Support/Godot" "${APPDATA:-/nonexistent}/Godot"; do
		for file in "$dir"/editor_settings-*.tres; do
			[ -f "$file" ] || continue
			sed -n 's/^export\/android\/android_sdk_path = "\(.*\)"$/\1/p' "$file" | head -n 1
		done
	done | sed -n '/./{p;q;}'
}

find_sdk() {
	for sdk in "$ANDROID_HOME" "$ANDROID_SDK_ROOT" "$(godot_sdk_setting)" "$HOME/Android/Sdk" "$HOME/Library/Android/sdk" \
			"${LOCALAPPDATA:-/nonexistent}/Android/Sdk"; do
		[ -n "$sdk" ] && has_exe "$sdk/platform-tools/adb" && { echo "$sdk"; return; }
	done
}

SDK=$(find_sdk)
if [ -n "$ADB" ]; then :
elif [ -n "$SDK" ]; then ADB="$SDK/platform-tools/adb"
elif command -v adb >/dev/null 2>&1; then ADB=adb
else die "adb not found: set ANDROID_HOME to the Android SDK, or set the SDK path in Godot's Editor Settings > Export > Android"
fi

adb() { "$ADB" "$@"; }

find_aapt2() {
	[ -n "$SDK" ] || return
	newest=$(ls "$SDK/build-tools" 2>/dev/null | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)
	[ -n "$newest" ] && has_exe "$SDK/build-tools/$newest/aapt2" && echo "$SDK/build-tools/$newest/aapt2"
}

# --- The device and the app -------------------------------------------------------------------------------------

need_device() {
	state=$(adb get-state 2>&1)
	[ "$state" = device ] && return
	case "$state" in
		*"more than one"*) die "more than one device: set ANDROID_SERIAL to one of: $(adb devices | sed -n 's/\tdevice$//p' | paste -sd ' ' -)" ;;
		*unauthorized*) die "the device hasn't allowed this computer: accept the USB debugging prompt on it" ;;
		*) die "no device: plug it in with USB debugging on (adb said: $state)" ;;
	esac
}

need_package() {
	[ -n "$package" ] && return
	[ -f "$STATE/package" ] && package=$(cat "$STATE/package")
	[ -n "$package" ] || die "no package known yet: run deploy first, or pass --package=<id>"
}

app_pid() { adb shell pidof "$package" 2>/dev/null | tr -d '\r'; }

wait_running() {
	i=0
	until pid=$(app_pid) && [ -n "$pid" ]; do
		i=$((i + 1))
		[ "$i" -gt 30 ] && die "$package didn't start within 15 s (see: sh addons/android_device/android.sh log)"
		sleep 0.5
	done
	if [ -z "$ready" ]; then
		sleep "$settle"
		return
	fi
	i=0
	until adb logcat -d --pid="$pid" -s godot:V | grep -q -F -- "$ready"; do
		i=$((i + 1))
		[ -n "$(app_pid)" ] || die "$package stopped before it was ready (see: sh addons/android_device/android.sh log)"
		[ "$i" -gt 120 ] && die "no \"$ready\" in the log within 60 s (see: sh addons/android_device/android.sh log)"
		sleep 0.5
	done
	sleep 0.5
}

launch() {
	adb shell input keyevent KEYCODE_WAKEUP
	adb shell monkey -p "$package" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 \
		|| die "couldn't launch $package: is it installed? (deploy installs it)"
	wait_running
	echo "android_device: $package is running"
}

install_apk() {
	[ -f "$APK" ] || die "no APK yet: run deploy first"
	aapt2=$(find_aapt2)
	if [ -n "$aapt2" ]; then
		package=$("$aapt2" dump packagename "$APK" 2>/dev/null | tr -d '\r')
		echo "$package" > "$STATE/package"
	elif [ -z "$package" ]; then
		need_package
	fi
	out=$(adb install -r "$APK" 2>&1) || die "install failed: $out"
	echo "android_device: installed $package"
}

# Quotes a word for the device's shell: adb shell joins its arguments into one command line there.
q() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }

# user://<path> in the app's data folder, as run-as sees it. Checked here, in the main shell, so usage() exits.
check_user_path() {
	case "$1" in
		*..*) usage "paths under user:// only" ;;
		/*|user://*) usage "give the path relative to user://, e.g. save.json" ;;
	esac
	user_file="files/$1"
}

# --- Commands ---------------------------------------------------------------------------------------------------

case "$command" in
	devices)
		adb devices -l
		;;
	deploy)
		need_device
		mkdir -p "$STATE"
		rm -f "$APK"
		echo "android_device: exporting with preset \"$preset\"..."
		# The absolute path matters: Godot resolves a relative export path against the project's preset folder.
		sh addons/gat_core/godot.sh --headless --path . --export-debug "$preset" "$PWD/$APK" > "$STATE/export.log" 2>&1
		[ -f "$APK" ] || { tail -n 20 "$STATE/export.log" >&2; die "export failed (full output: $STATE/export.log)"; }
		install_apk
		launch
		;;
	install)
		need_device
		install_apk
		;;
	launch)
		need_device; need_package
		launch
		;;
	stop)
		need_device; need_package
		adb shell am force-stop "$package"
		;;
	screenshot)
		file=$(arg_n 2)
		[ -n "$file" ] || usage "screenshot needs a file name"
		need_device
		adb exec-out screencap -p > "$file" && [ -s "$file" ] || die "screenshot failed"
		echo "android_device: saved $file"
		;;
	away)
		seconds=$(arg_n 2)
		case "$seconds" in ''|*[!0-9]*) usage "away needs a whole number of seconds" ;; esac
		need_device; need_package
		if [ -n "$cold" ]; then
			adb shell am force-stop "$package"
		else
			adb shell input keyevent KEYCODE_HOME
		fi
		echo "android_device: away for $seconds s..."
		sleep "$seconds"
		launch
		;;
	user)
		need_device; need_package
		case "$(arg_n 2)" in
			ls)
				check_user_path "$(arg_n 3)"
				adb shell run-as "$package" ls -la "$(q "$user_file")"
				;;
			cat)
				[ -n "$(arg_n 3)" ] || usage "user cat needs a path"
				check_user_path "$(arg_n 3)"
				adb shell run-as "$package" cat "$(q "$user_file")"
				;;
			push)
				local_file=$(arg_n 3); target=$(arg_n 4)
				[ -f "$local_file" ] && [ -n "$target" ] || usage "user push needs an existing local file and a user:// path"
				check_user_path "$target"
				adb shell run-as "$package" sh -c "$(q "cat > $(q "$user_file")")" < "$local_file" \
					|| die "push failed"
				echo "android_device: copied $local_file to user://$target"
				;;
			rm)
				[ -n "$(arg_n 3)" ] || usage "user rm needs a path"
				check_user_path "$(arg_n 3)"
				adb shell run-as "$package" rm "$(q "$user_file")"
				;;
			*) usage "user needs ls, cat, push or rm" ;;
		esac
		;;
	log)
		need_device
		if [ -n "$clear" ]; then
			adb logcat -c
		else
			[ -n "$package" ] || [ ! -f "$STATE/package" ] || package=$(cat "$STATE/package")
			pid=
			[ -z "$package" ] || pid=$(app_pid)
			if [ -n "$pid" ]; then adb logcat -d --pid="$pid" -s godot:V; else adb logcat -d -s godot:V; fi
		fi
		;;
	'') usage "no command" ;;
	*) usage "unknown command $command" ;;
esac
