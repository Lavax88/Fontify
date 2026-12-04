#!/system/bin/sh
# Fontify - service.sh
# Runs at late_start service

MODDIR=${0%/*}
[ -f "$MODDIR/bin/lib_overlay.sh" ] && . "$MODDIR/bin/lib_overlay.sh"

# Wait for boot completion
until [ "$(getprop sys.boot_completed)" = "1" ]; do
    sleep 2
done

# Ensure SELinux context on system/product overlay is intact
[ -d "$MODDIR/system" ] && chcon -R u:object_r:system_file:s0 "$MODDIR/system" 2>/dev/null
[ -d "$MODDIR/product" ] && chcon -R u:object_r:system_file:s0 "$MODDIR/product" 2>/dev/null

# Clear FontManagerService runtime table and caches so GMS font updates do not override custom fonts
if [ -f "$MODDIR/data/custom_font.ttf" ] && [ -s "$MODDIR/data/custom_font.ttf" ]; then
    cmd font clear 2>/dev/null || true
    command -v clear_android_font_caches >/dev/null 2>&1 && clear_android_font_caches
    command -v sync_gms_font_cache >/dev/null 2>&1 && sync_gms_font_cache "$MODDIR"

    # Guard against post-boot GMS font updates re-populating /data/fonts/files/
    (
        while [ ! -f "$MODDIR/disable" ] && [ -f "$MODDIR/data/custom_font.ttf" ] && [ -s "$MODDIR/data/custom_font.ttf" ]; do
            if [ -f /data/fonts/config/config.xml ] || [ -n "$(ls -A /data/fonts/files 2>/dev/null)" ]; then
                cmd font clear 2>/dev/null || true
            fi
            command -v sync_gms_font_cache >/dev/null 2>&1 && sync_gms_font_cache "$MODDIR"
            sleep 60
        done
    ) &
else
    command -v unsync_gms_font_cache >/dev/null 2>&1 && unsync_gms_font_cache "$MODDIR"
    command -v clear_android_font_caches >/dev/null 2>&1 && clear_android_font_caches
fi
