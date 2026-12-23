#!/system/bin/sh
# Fontify - restore_stock.sh
# Safely reverts all font overlays and restores original stock system fonts

. "${0%/*}/lib_overlay.sh"
MODDIR="$(resolve_moddir "$0")"

DATA_DIR="$MODDIR/data"

# 1. Clean custom font active files
rm -f "$DATA_DIR/current_font.json" "$DATA_DIR/custom_font.ttf" 2>/dev/null
rm -f "$DATA_DIR/.staged_font_pending" 2>/dev/null
rm -f /data/local/tmp/fontify_custom_font.ttf 2>/dev/null

# Mark full reboot requirement to prevent bootloops on soft reboot
touch "$DATA_DIR/.full_reboot_required" 2>/dev/null

# 2. Revert text font overlays while preserving custom emoji if active
if [ -f "$DATA_DIR/custom_emoji.ttf" ] && [ -s "$DATA_DIR/custom_emoji.ttf" ]; then
    # Emoji overlay is still active - remove only typeface fonts and etc configs
    find "$MODDIR/system/fonts" -maxdepth 1 -type f ! -name "NotoColorEmoji*" -exec rm -f {} + 2>/dev/null
    find "$MODDIR/product/fonts" -maxdepth 1 -type f ! -name "NotoColorEmoji*" -exec rm -f {} + 2>/dev/null
    find "$MODDIR/system/product/fonts" -maxdepth 1 -type f ! -name "NotoColorEmoji*" -exec rm -f {} + 2>/dev/null
    rm -rf "$MODDIR/system/etc" 2>/dev/null
    rm -rf "$MODDIR/system/system_ext" 2>/dev/null
    rm -rf "$MODDIR/system/product/etc" 2>/dev/null
    rm -rf "$MODDIR/product/etc" 2>/dev/null
    if [ -f "$MODDIR/bin/nomount_sync.sh" ]; then
        sh "$MODDIR/bin/nomount_sync.sh" del_fonts 2>/dev/null
    fi
else
    # Neither font nor emoji active - wipe overlay tree
    rm -rf "$MODDIR/system" 2>/dev/null
    rm -rf "$MODDIR/product" 2>/dev/null
    if [ -f "$MODDIR/bin/nomount_sync.sh" ]; then
        sh "$MODDIR/bin/nomount_sync.sh" del_all 2>/dev/null
    fi
fi

# 3. Clean font caches and updatable font overrides from storage.
# NoMount VFS rules are safely synchronized on next boot by post-fs-data.sh.
unsync_gms_font_cache "$MODDIR"
clear_android_font_caches

echo '{"success": true, "message": "Custom font removed and stock font restored. Please reboot to apply."}'
exit 0
