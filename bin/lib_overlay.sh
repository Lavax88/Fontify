#!/system/bin/sh
# Fontify - lib_overlay.sh
# Shared POSIX shell module for MODDIR resolution, font/emoji overlay population,
# SELinux permissions, and Android font cache cleanup.

resolve_moddir() {
    _script_path="$1"
    if [ -d "/data/adb/modules/fontify" ]; then
        printf '%s\n' "/data/adb/modules/fontify"
    elif [ -d "/data/adb/modules/custom_font_installer" ]; then
        printf '%s\n' "/data/adb/modules/custom_font_installer"
    else
        printf '%s\n' "${_script_path%/*}/.."
    fi
}

populate_font_overlay() {
    _ov_moddir="$1"
    _ov_src="$2"
    [ -f "$_ov_src" ] && [ -s "$_ov_src" ] || return 1

    mkdir -p "$_ov_moddir/system/fonts" "$_ov_moddir/product/fonts" "$_ov_moddir/system/product/fonts" 2>/dev/null

    cp -af "$_ov_src" "$_ov_moddir/system/fonts/Roboto-Regular.ttf" 2>/dev/null
    cp -af "$_ov_src" "$_ov_moddir/system/fonts/RobotoFlex-Regular.ttf" 2>/dev/null
    rm -f "$_ov_moddir/system/fonts/RobotoStatic-Regular.ttf" 2>/dev/null
    cp -af "$_ov_src" "$_ov_moddir/system/fonts/DroidSans.ttf" 2>/dev/null
    cp -af "$_ov_src" "$_ov_moddir/system/fonts/DroidSans-Bold.ttf" 2>/dev/null

    for _target in Roboto-Bold.ttf Roboto-Italic.ttf Roboto-BoldItalic.ttf Roboto-Medium.ttf Roboto-MediumItalic.ttf Roboto-Light.ttf Roboto-LightItalic.ttf Roboto-Thin.ttf Roboto-ThinItalic.ttf Roboto-Black.ttf Roboto-BlackItalic.ttf SourceSansPro-Regular.ttf SourceSansPro-Bold.ttf SourceSansPro-SemiBold.ttf SourceSansPro-Italic.ttf SourceSansPro-BoldItalic.ttf SourceSansPro-SemiBoldItalic.ttf; do
        cp -af "$_ov_src" "$_ov_moddir/system/fonts/$_target" 2>/dev/null
    done

    if [ -d /product/fonts ]; then
        for _pf in /product/fonts/GoogleSans*.ttf /product/fonts/GoogleSansFlex*.ttf /product/fonts/GoogleSansText*.ttf; do
            [ -f "$_pf" ] || continue
            case "$_pf" in
                *Clock*) continue ;; # Preserve lockscreen clock fonts
                *)
                    _base="$(basename "$_pf")"
                    cp -af "$_ov_src" "$_ov_moddir/product/fonts/$_base" 2>/dev/null
                    cp -af "$_ov_src" "$_ov_moddir/system/product/fonts/$_base" 2>/dev/null
                    ;;
            esac
        done
    fi

    if is_force_apps_enabled "$_ov_moddir"; then
        if [ -d /system_ext/fonts ]; then
            mkdir -p "$_ov_moddir/system/system_ext/fonts" 2>/dev/null
            for _sf in /system_ext/fonts/*.ttf /system_ext/fonts/*.otf; do
                [ -f "$_sf" ] || continue
                _base="$(basename "$_sf")"
                case "$_base" in
                    *Clock*|*Emoji*|*Symbol*|*Icon*|*Math*) continue ;;
                    GoogleSans*|Roboto*|OnePlusSans*|MiSans*|OPSans*|SamsungOne*|Inter*)
                        cp -af "$_ov_src" "$_ov_moddir/system/system_ext/fonts/$_base" 2>/dev/null
                        ;;
                esac
            done
        fi
    else
        rm -rf "$_ov_moddir/system/system_ext" 2>/dev/null
    fi

    populate_fallback_xml "$_ov_moddir"
}

is_force_apps_enabled() {
    _fa_moddir="$1"
    [ -f "$_fa_moddir/data/force_apps.conf" ] && grep -q "^enabled=1" "$_fa_moddir/data/force_apps.conf" 2>/dev/null
}

unsync_gms_font_cache() {
    _un_moddir="$1"
    if [ -r /proc/mounts ]; then
        awk '$2 ~ /^\/data\/data\/com\.google\.android\.gms\/files\/fonts\// { print $2 }' /proc/mounts 2>/dev/null | while IFS= read -r _mp; do
            umount "$_mp" 2>/dev/null || umount -l "$_mp" 2>/dev/null || true
        done
    fi
    # Clean any previously overwritten (non-bind-mounted) GMS font files matching custom_font.ttf size
    if [ -n "$_un_moddir" ] && [ -f "$_un_moddir/data/custom_font.ttf" ] && [ -d /data/data/com.google.android.gms/files/fonts ]; then
        _cust_sz=$(wc -c < "$_un_moddir/data/custom_font.ttf" 2>/dev/null || echo 0)
        if [ "$_cust_sz" -gt 1000 ]; then
            find /data/data/com.google.android.gms/files/fonts -type f \( -name "*.ttf" -o -name "*.otf" \) 2>/dev/null | while IFS= read -r _f; do
                _fsz=$(wc -c < "$_f" 2>/dev/null || echo 0)
                if [ "$_fsz" -eq "$_cust_sz" ]; then
                    rm -f "$_f" 2>/dev/null || true
                fi
            done
        fi
    fi
}

sync_gms_font_cache() {
    _gms_moddir="$1"
    _gms_font="$_gms_moddir/data/custom_font.ttf"
    if ! is_force_apps_enabled "$_gms_moddir"; then
        unsync_gms_font_cache "$_gms_moddir"
        return 0
    fi
    [ -f "$_gms_font" ] && [ -s "$_gms_font" ] || return 0

    chmod 644 "$_gms_font" 2>/dev/null
    chcon u:object_r:system_file:s0 "$_gms_font" 2>/dev/null

    if [ -d /data/data/com.google.android.gms/files/fonts ]; then
        find /data/data/com.google.android.gms/files/fonts -type f \( -name "*.ttf" -o -name "*.otf" \) 2>/dev/null | while IFS= read -r _f; do
            [ -f "$_f" ] || continue
            case "$(basename "$_f")" in
                *Emoji*|*Icon*|*Symbol*|*Clock*|*Math*) continue ;;
            esac
            if ! grep -Fq " $_f " /proc/mounts 2>/dev/null; then
                mount -o bind "$_gms_font" "$_f" 2>/dev/null || true
            fi
        done
    fi

    rm -rf /data/data/com.android.vending/cache/fonts* 2>/dev/null
}

populate_fallback_xml() {
    _fb_moddir="$1"
    command -v awk >/dev/null 2>&1 || return 0

    _fb_font=""
    if [ -f /system/fonts/RobotoStatic-Regular.ttf ]; then
        _fb_font="RobotoStatic-Regular.ttf"
    elif [ -f /system/fonts/NotoSerif-Regular.ttf ]; then
        _fb_font="NotoSerif-Regular.ttf"
    fi
    [ -n "$_fb_font" ] || return 0

    _force_apps=0
    is_force_apps_enabled "$_fb_moddir" && _force_apps=1

    mkdir -p "$_fb_moddir/system/etc" 2>/dev/null
    for _xml_src in /system/etc/fonts.xml /system/etc/font_fallback.xml; do
        [ -f "$_xml_src" ] || continue
        _xml_dest="$_fb_moddir/system/etc/$(basename "$_xml_src")"
        _xml_tmp="${_xml_dest}.tmp"
        if [ "$_force_apps" -eq 0 ] && grep -q "fontify-fallback" "$_xml_src" 2>/dev/null; then
            cat "$_xml_src" > "$_xml_tmp" 2>/dev/null
        else
            awk -v fb="$_fb_font" -v force="$_force_apps" '
                /fontify-fallback/ { has_fb = 1 }
                /<family/ {
                    in_target = 0
                    if (force == 1) {
                        low = tolower($0)
                        if (low ~ /name="(sans-serif[^"]*|google-sans[^"]*|product-sans[^"]*|roboto[^"]*)"/ &&
                            low !~ /(emoji|symbol|math|clock|monospace|serif-monospace)/) {
                            in_target = 1
                        }
                    }
                }
                /<\/family>/ { in_target = 0 }
                {
                    if (force == 1 && in_target == 1 && $0 ~ /<font[^>]*>[^<]+\.(ttf|otf)<\/font>/) {
                        sub(/>[^<]+\.(ttf|otf)<\/font>/, ">Roboto-Regular.ttf</font>")
                    }
                }
                /<\/familyset>/ && !done && !has_fb {
                    print "    <!-- fontify-fallback -->"
                    print "    <family>"
                    print "        <font weight=\"400\" style=\"normal\">" fb "</font>"
                    print "    </family>"
                    done = 1
                }
                { print }
            ' "$_xml_src" > "$_xml_tmp" 2>/dev/null
        fi

        if [ -s "$_xml_tmp" ] && grep -q "</familyset>" "$_xml_tmp" 2>/dev/null; then
            mv -f "$_xml_tmp" "$_xml_dest" 2>/dev/null
        else
            rm -f "$_xml_tmp" 2>/dev/null
        fi
    done
}

populate_emoji_overlay() {
    _ov_moddir="$1"
    _ov_src="$2"
    [ -f "$_ov_src" ] && [ -s "$_ov_src" ] || return 1

    mkdir -p "$_ov_moddir/system/fonts" "$_ov_moddir/product/fonts" "$_ov_moddir/system/product/fonts" 2>/dev/null

    cp -af "$_ov_src" "$_ov_moddir/system/fonts/NotoColorEmoji.ttf" 2>/dev/null
    cp -af "$_ov_src" "$_ov_moddir/product/fonts/NotoColorEmoji.ttf" 2>/dev/null
    cp -af "$_ov_src" "$_ov_moddir/system/product/fonts/NotoColorEmoji.ttf" 2>/dev/null

    # Preserve stock NotoColorEmojiFlags.ttf so regional country flags always render
    rm -f "$_ov_moddir/system/fonts/NotoColorEmojiFlags.ttf" 2>/dev/null
    rm -f "$_ov_moddir/product/fonts/NotoColorEmojiFlags.ttf" 2>/dev/null

    if [ -f /system/fonts/NotoColorEmojiLegacy.ttf ]; then
        cp -af "$_ov_src" "$_ov_moddir/system/fonts/NotoColorEmojiLegacy.ttf" 2>/dev/null
    fi
}

apply_overlay_permissions() {
    _ov_moddir="$1"
    for _dir in "$_ov_moddir/system" "$_ov_moddir/product"; do
        if [ -d "$_dir" ]; then
            chown -R 0:0 "$_dir" 2>/dev/null
            chmod -R 755 "$_dir" 2>/dev/null
            find "$_dir" -type f -exec chmod 644 {} + 2>/dev/null
            chcon -R u:object_r:system_file:s0 "$_dir" 2>/dev/null
        fi
    done
}

clear_android_font_caches() {
    rm -rf /data/fonts/files/* 2>/dev/null
    rm -rf /data/fonts/config/* 2>/dev/null
    rm -rf /data/system/font_cache/* 2>/dev/null
}
