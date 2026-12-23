#!/system/bin/sh
# Fontify - force_apps.sh
# Author: Lava
# Manages the experimental "Force Custom Font in Apps" configuration.

. "${0%/*}/lib_overlay.sh"
MODDIR="$(resolve_moddir "$0")"
DATA_DIR="$MODDIR/data"
CONF_FILE="$DATA_DIR/force_apps.conf"

ACTION="${1:-get}"
VALUE="${2:-0}"

case "$ACTION" in
    get)
        if is_force_apps_enabled "$MODDIR"; then
            echo '{"enabled": true}'
        else
            echo '{"enabled": false}'
        fi
        ;;
    set)
        mkdir -p "$DATA_DIR" 2>/dev/null
        if [ "$VALUE" = "1" ] || [ "$VALUE" = "true" ]; then
            ENABLED_NUM=1
            ENABLED_BOOL=true
        else
            ENABLED_NUM=0
            ENABLED_BOOL=false
        fi

        printf 'enabled=%s\n' "$ENABLED_NUM" > "$CONF_FILE"
        chmod 644 "$CONF_FILE" 2>/dev/null

        REBOOT_REQ=false
        if [ -f "$DATA_DIR/custom_font.ttf" ] && [ -s "$DATA_DIR/custom_font.ttf" ]; then
            touch "$DATA_DIR/.staged_font_pending" 2>/dev/null
            REBOOT_REQ=true
        fi

        printf '{"success": true, "enabled": %s, "reboot_required": %s}\n' "$ENABLED_BOOL" "$REBOOT_REQ"
        ;;
    *)
        echo '{"success": false, "error": "Unknown action"}'
        exit 1
        ;;
esac
