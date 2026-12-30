#!/bin/bash

if type update-alternatives 2>/dev/null >&1; then
    # Remove previous link if it doesn't use update-alternatives
    if [ -L '/usr/bin/${executable}' -a -e '/usr/bin/${executable}' -a "`readlink '/usr/bin/${executable}'`" != '/etc/alternatives/${executable}' ]; then
        rm -f '/usr/bin/${executable}'
    fi
    update-alternatives --install '/usr/bin/${executable}' '${executable}' '/opt/${sanitizedProductName}/${executable}' 100 || ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
else
    ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
fi

# Chromium's sandbox helper. Always set up: Ubuntu 23.10 and later refuse user namespaces to ordinary programs,
# which cannot be seen from here (this script runs as root).
chown root:root '/opt/${sanitizedProductName}/chrome-sandbox' && chmod 4755 '/opt/${sanitizedProductName}/chrome-sandbox' || true

# a project opened from the file manager arrives as a path, not as a web address
sed -i 's/%U/%f/' '/usr/share/applications/${executable}.desktop' || true

if hash update-mime-database 2>/dev/null; then
    update-mime-database /usr/share/mime || true
fi

if hash update-desktop-database 2>/dev/null; then
    update-desktop-database /usr/share/applications || true
fi
