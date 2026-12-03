#!/usr/bin/env python3
"""Génère ios/Nocta.xcodeproj/project.pbxproj (dossiers synchronisés, Xcode 16+).

Usage : python3 tools/generate_project.py   (depuis le dossier ios/)
Modifie BUNDLE_ID / TEAM ci-dessous si besoin, puis relance.
"""
import hashlib, os

BUNDLE_ID = 'com.olascarl1.nocta'
TEAM = 'MZPKPA566T'
IOS = '17.0'

def oid(name):
    return hashlib.md5(('nocta-' + name).encode()).hexdigest()[:24].upper()

APP = dict(name='Nocta', product='Nocta.app', kind='app', groups=['Nocta', 'Shared', 'ScreenTime', 'Lang'],
           info='Config/Nocta-Info.plist', ent='Config/Nocta.entitlements', bundle='$(NOCTA_BUNDLE_ID)')
EXTS = [
    dict(name='NoctaWidgetExtension', product='NoctaWidgetExtension.appex', kind='ext', groups=['NoctaWidget', 'Shared', 'Lang'],
         info='Config/NoctaWidget-Info.plist', ent='Config/NoctaWidget.entitlements', bundle='$(NOCTA_BUNDLE_ID).widget'),
    dict(name='NoctaMonitorExtension', product='NoctaMonitorExtension.appex', kind='ext', groups=['NoctaMonitor', 'ScreenTime', 'Lang'],
         info='Config/NoctaMonitor-Info.plist', ent='Config/NoctaMonitor.entitlements', bundle='$(NOCTA_BUNDLE_ID).monitor'),
    dict(name='NoctaShieldExtension', product='NoctaShieldExtension.appex', kind='ext', groups=['NoctaShield', 'ScreenTime', 'Lang'],
         info='Config/NoctaShield-Info.plist', ent='Config/NoctaShield.entitlements', bundle='$(NOCTA_BUNDLE_ID).shield'),
    dict(name='NoctaShieldActionExtension', product='NoctaShieldActionExtension.appex', kind='ext', groups=['NoctaShieldAction', 'ScreenTime', 'Lang'],
         info='Config/NoctaShieldAction-Info.plist', ent='Config/NoctaShieldAction.entitlements', bundle='$(NOCTA_BUNDLE_ID).shieldaction'),
    dict(name='NoctaReportExtension', product='NoctaReportExtension.appex', kind='ext', groups=['NoctaReport', 'Lang'],
         info='Config/NoctaReport-Info.plist', ent='Config/NoctaReport.entitlements', bundle='$(NOCTA_BUNDLE_ID).report'),
]
TARGETS = [APP] + EXTS
GROUPS = ['Nocta', 'NoctaWidget', 'NoctaMonitor', 'NoctaShield', 'NoctaShieldAction', 'NoctaReport', 'Shared', 'ScreenTime', 'Lang']

SCRIPT = r'''set -e
# Copie la web app (dossier parent) dans le bundle, sous web/
WEB="${SRCROOT}/.."
DEST="${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}/web"
rm -rf "$DEST"
mkdir -p "$DEST"
cp "$WEB/index.html" "$WEB/privacy.html" "$WEB/manifest.json" "$DEST/"
cp -R "$WEB/css" "$WEB/js" "$WEB/icons" "$DEST/"
find "$DEST" -name .DS_Store -delete
'''

def q(v):
    return v if v.replace('_', '').replace('.', '').replace('/', '').isalnum() and v else '"' + v.replace('"', '\\"') + '"'

def lst(items):
    return '(\n' + ''.join(f'\t\t\t\t\t{i},\n' for i in items) + '\t\t\t\t)'

COMMON = {
    'ALWAYS_SEARCH_USER_PATHS': 'NO', 'ASSETCATALOG_COMPILER_GENERATE_SWIFT_ASSET_SYMBOL_EXTENSIONS': 'YES',
    'CLANG_ENABLE_MODULES': 'YES', 'CLANG_ENABLE_OBJC_ARC': 'YES', 'COPY_PHASE_STRIP': 'NO',
    'ENABLE_STRICT_OBJC_MSGSEND': 'YES', 'ENABLE_USER_SCRIPT_SANDBOXING': 'NO', 'GCC_C_LANGUAGE_STANDARD': 'gnu17',
    'IPHONEOS_DEPLOYMENT_TARGET': IOS, 'LOCALIZATION_PREFERS_STRING_CATALOGS': 'YES',
    'NOCTA_BUNDLE_ID': BUNDLE_ID, 'SDKROOT': 'iphoneos', 'SWIFT_VERSION': '5.0',
}
PROJ = {
    'Debug': {**COMMON, 'DEBUG_INFORMATION_FORMAT': 'dwarf', 'ENABLE_TESTABILITY': 'YES', 'GCC_OPTIMIZATION_LEVEL': '0',
              'GCC_PREPROCESSOR_DEFINITIONS': lst(['"DEBUG=1"', '"$(inherited)"']), 'ONLY_ACTIVE_ARCH': 'YES',
              'SWIFT_ACTIVE_COMPILATION_CONDITIONS': '"DEBUG $(inherited)"', 'SWIFT_OPTIMIZATION_LEVEL': '"-Onone"'},
    'Release': {**COMMON, 'DEBUG_INFORMATION_FORMAT': '"dwarf-with-dsym"', 'ENABLE_NS_ASSERTIONS': 'NO',
                'SWIFT_COMPILATION_MODE': 'wholemodule', 'VALIDATE_PRODUCT': 'YES'},
}

def target_settings(t):
    s = {
        'CODE_SIGN_ENTITLEMENTS': t['ent'], 'CODE_SIGN_STYLE': 'Automatic', 'CURRENT_PROJECT_VERSION': '1',
        'DEVELOPMENT_TEAM': TEAM, 'GENERATE_INFOPLIST_FILE': 'YES', 'INFOPLIST_FILE': q(t['info']),
        'INFOPLIST_KEY_CFBundleDisplayName': 'Nocta', 'MARKETING_VERSION': '1.0',
        'PRODUCT_BUNDLE_IDENTIFIER': q(t['bundle']), 'PRODUCT_NAME': '"$(TARGET_NAME)"',
        'SWIFT_EMIT_LOC_STRINGS': 'YES', 'TARGETED_DEVICE_FAMILY': '1',
    }
    if t['kind'] == 'app':
        s.update({
            'ASSETCATALOG_COMPILER_APPICON_NAME': 'AppIcon',
            'INFOPLIST_KEY_LSApplicationCategoryType': '"public.app-category.healthcare-fitness"',
            'INFOPLIST_KEY_NSHealthShareUsageDescription': '"Nocta lit tes données de sommeil (heure de coucher, d’endormissement et de réveil) pour colorer tes nuits et calculer tes statistiques. Elles restent sur ton iPhone."',
            'INFOPLIST_KEY_UIApplicationSceneManifest_Generation': 'YES',
            'INFOPLIST_KEY_UIApplicationSupportsIndirectInputEvents': 'YES',
            'INFOPLIST_KEY_UISupportedInterfaceOrientations': 'UIInterfaceOrientationPortrait',
            'LD_RUNPATH_SEARCH_PATHS': lst(['"$(inherited)"', '"@executable_path/Frameworks"']),
        })
    else:
        s.update({'SKIP_INSTALL': 'YES',
                  'LD_RUNPATH_SEARCH_PATHS': lst(['"$(inherited)"', '"@executable_path/Frameworks"', '"@executable_path/../../Frameworks"'])})
    return s

def conf(cid, name, settings):
    body = ''.join(f'\t\t\t\t{k} = {v};\n' for k, v in sorted(settings.items()))
    return f'\t\t{cid} /* {name} */ = {{\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {{\n{body}\t\t\t}};\n\t\t\tname = {name};\n\t\t}};\n'

def phase(pid, isa, name, files=()):
    f = ''.join(f'\t\t\t\t{x},\n' for x in files)
    return f'\t\t{pid} /* {name} */ = {{\n\t\t\tisa = {isa};\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n{f}\t\t\t);\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t}};\n'

O = []  # sections
add = O.append
PROJ_ID, MAIN, PRODUCTS = oid('PROJ'), oid('MAINGROUP'), oid('PRODUCTS')

add('/* Begin PBXBuildFile section */\n')
for e in EXTS:
    add(f"\t\t{oid('BF_' + e['name'])} /* {e['product']} in Embed Foundation Extensions */ = {{isa = PBXBuildFile; fileRef = {oid('P_' + e['name'])}; settings = {{ATTRIBUTES = (RemoveHeadersOnCopy, ); }}; }};\n")
add('/* End PBXBuildFile section */\n\n/* Begin PBXContainerItemProxy section */\n')
for e in EXTS:
    add(f"\t\t{oid('PX_' + e['name'])} /* PBXContainerItemProxy */ = {{\n\t\t\tisa = PBXContainerItemProxy;\n\t\t\tcontainerPortal = {PROJ_ID} /* Project object */;\n\t\t\tproxyType = 1;\n\t\t\tremoteGlobalIDString = {oid('T_' + e['name'])};\n\t\t\tremoteInfo = {e['name']};\n\t\t}};\n")
add('/* End PBXContainerItemProxy section */\n\n/* Begin PBXCopyFilesBuildPhase section */\n')
embed = [oid('BF_' + e['name']) for e in EXTS]
add(f"\t\t{oid('EMBED')} /* Embed Foundation Extensions */ = {{\n\t\t\tisa = PBXCopyFilesBuildPhase;\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tdstPath = \"\";\n\t\t\tdstSubfolderSpec = 13;\n\t\t\tfiles = (\n" + ''.join(f'\t\t\t\t{x},\n' for x in embed) + "\t\t\t);\n\t\t\tname = \"Embed Foundation Extensions\";\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t};\n")
add('/* End PBXCopyFilesBuildPhase section */\n\n/* Begin PBXFileReference section */\n')
for t in TARGETS:
    ftype = 'wrapper.application' if t['kind'] == 'app' else '"wrapper.app-extension"'
    add(f"\t\t{oid('P_' + t['name'])} /* {t['product']} */ = {{isa = PBXFileReference; explicitFileType = {ftype}; includeInIndex = 0; path = {t['product']}; sourceTree = BUILT_PRODUCTS_DIR; }};\n")
add('/* End PBXFileReference section */\n\n/* Begin PBXFileSystemSynchronizedRootGroup section */\n')
for g in GROUPS:
    add(f"\t\t{oid('G_' + g)} /* {g} */ = {{isa = PBXFileSystemSynchronizedRootGroup; path = {g}; sourceTree = \"<group>\"; }};\n")
add('/* End PBXFileSystemSynchronizedRootGroup section */\n\n/* Begin PBXFrameworksBuildPhase section */\n')
for t in TARGETS:
    add(phase(oid('F_' + t['name']), 'PBXFrameworksBuildPhase', 'Frameworks'))
add('/* End PBXFrameworksBuildPhase section */\n\n/* Begin PBXGroup section */\n')
add(f"\t\t{MAIN} = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n" + ''.join(f"\t\t\t\t{oid('G_' + g)} /* {g} */,\n" for g in GROUPS) + f"\t\t\t\t{PRODUCTS} /* Products */,\n\t\t\t);\n\t\t\tsourceTree = \"<group>\";\n\t\t}};\n")
add(f"\t\t{PRODUCTS} /* Products */ = {{\n\t\t\tisa = PBXGroup;\n\t\t\tchildren = (\n" + ''.join(f"\t\t\t\t{oid('P_' + t['name'])} /* {t['product']} */,\n" for t in TARGETS) + "\t\t\t);\n\t\t\tname = Products;\n\t\t\tsourceTree = \"<group>\";\n\t\t};\n")
add('/* End PBXGroup section */\n\n/* Begin PBXNativeTarget section */\n')
for t in TARGETS:
    n = t['name']
    phases = [oid('S_' + n), oid('F_' + n), oid('R_' + n)]
    deps = []
    if t['kind'] == 'app':
        phases += [oid('SCRIPT'), oid('EMBED')]
        deps = [oid('D_' + e['name']) for e in EXTS]
    ptype = 'com.apple.product-type.application' if t['kind'] == 'app' else 'com.apple.product-type.app-extension'
    add(f"\t\t{oid('T_' + n)} /* {n} */ = {{\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildConfigurationList = {oid('CL_' + n)};\n"
        f"\t\t\tbuildPhases = (\n" + ''.join(f'\t\t\t\t{p},\n' for p in phases) + "\t\t\t);\n\t\t\tbuildRules = (\n\t\t\t);\n"
        f"\t\t\tdependencies = (\n" + ''.join(f'\t\t\t\t{d},\n' for d in deps) + "\t\t\t);\n"
        f"\t\t\tfileSystemSynchronizedGroups = (\n" + ''.join(f"\t\t\t\t{oid('G_' + g)} /* {g} */,\n" for g in t['groups']) + "\t\t\t);\n"
        f"\t\t\tname = {n};\n\t\t\tpackageProductDependencies = (\n\t\t\t);\n\t\t\tproductName = {n};\n"
        f"\t\t\tproductReference = {oid('P_' + n)} /* {t['product']} */;\n\t\t\tproductType = \"{ptype}\";\n\t\t}};\n")
add('/* End PBXNativeTarget section */\n\n/* Begin PBXProject section */\n')
attrs = ''.join(f"\t\t\t\t\t{oid('T_' + t['name'])} = {{\n\t\t\t\t\t\tCreatedOnToolsVersion = 16.0;\n\t\t\t\t\t}};\n" for t in TARGETS)
add(f"\t\t{PROJ_ID} /* Project object */ = {{\n\t\t\tisa = PBXProject;\n\t\t\tattributes = {{\n\t\t\t\tBuildIndependentTargetsInParallel = 1;\n\t\t\t\tLastSwiftUpdateCheck = 1600;\n\t\t\t\tLastUpgradeCheck = 1600;\n\t\t\t\tTargetAttributes = {{\n{attrs}\t\t\t\t}};\n\t\t\t}};\n"
    f"\t\t\tbuildConfigurationList = {oid('CL_PROJ')};\n\t\t\tdevelopmentRegion = fr;\n\t\t\thasScannedForEncodings = 0;\n\t\t\tknownRegions = (\n\t\t\t\tfr,\n\t\t\t\ten,\n\t\t\t\tBase,\n\t\t\t);\n"
    f"\t\t\tmainGroup = {MAIN};\n\t\t\tminimizedProjectReferenceProxies = 1;\n\t\t\tpreferredProjectObjectVersion = 77;\n\t\t\tproductRefGroup = {PRODUCTS} /* Products */;\n"
    f"\t\t\tprojectDirPath = \"\";\n\t\t\tprojectRoot = \"\";\n\t\t\ttargets = (\n" + ''.join(f"\t\t\t\t{oid('T_' + t['name'])} /* {t['name']} */,\n" for t in TARGETS) + "\t\t\t);\n\t\t};\n")
add('/* End PBXProject section */\n\n/* Begin PBXResourcesBuildPhase section */\n')
for t in TARGETS:
    add(phase(oid('R_' + t['name']), 'PBXResourcesBuildPhase', 'Resources'))
esc = SCRIPT.replace('\\', '\\\\').replace('"', '\\"').replace('\n', '\\n')
add('/* End PBXResourcesBuildPhase section */\n\n/* Begin PBXShellScriptBuildPhase section */\n')
add(f"\t\t{oid('SCRIPT')} /* Copy web app */ = {{\n\t\t\tisa = PBXShellScriptBuildPhase;\n\t\t\talwaysOutOfDate = 1;\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n\t\t\t);\n\t\t\tinputFileListPaths = (\n\t\t\t);\n\t\t\tinputPaths = (\n\t\t\t);\n\t\t\tname = \"Copy web app\";\n\t\t\toutputFileListPaths = (\n\t\t\t);\n\t\t\toutputPaths = (\n\t\t\t);\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t\tshellPath = /bin/sh;\n\t\t\tshellScript = \"{esc}\";\n\t\t}};\n")
add('/* End PBXShellScriptBuildPhase section */\n\n/* Begin PBXSourcesBuildPhase section */\n')
for t in TARGETS:
    add(phase(oid('S_' + t['name']), 'PBXSourcesBuildPhase', 'Sources'))
add('/* End PBXSourcesBuildPhase section */\n\n/* Begin PBXTargetDependency section */\n')
for e in EXTS:
    add(f"\t\t{oid('D_' + e['name'])} /* PBXTargetDependency */ = {{\n\t\t\tisa = PBXTargetDependency;\n\t\t\ttarget = {oid('T_' + e['name'])} /* {e['name']} */;\n\t\t\ttargetProxy = {oid('PX_' + e['name'])} /* PBXContainerItemProxy */;\n\t\t}};\n")
add('/* End PBXTargetDependency section */\n\n/* Begin XCBuildConfiguration section */\n')
for cfg in ('Debug', 'Release'):
    add(conf(oid(f'C_PROJ_{cfg}'), cfg, PROJ[cfg]))
    for t in TARGETS:
        add(conf(oid(f"C_{t['name']}_{cfg}"), cfg, target_settings(t)))
add('/* End XCBuildConfiguration section */\n\n/* Begin XCConfigurationList section */\n')
for key, label in [('PROJ', 'PBXProject "Nocta"')] + [(t['name'], f'PBXNativeTarget "{t["name"]}"') for t in TARGETS]:
    add(f"\t\t{oid('CL_' + key)} /* Build configuration list for {label} */ = {{\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n\t\t\t\t{oid(f'C_{key}_Debug')} /* Debug */,\n\t\t\t\t{oid(f'C_{key}_Release')} /* Release */,\n\t\t\t);\n\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t}};\n")
add('/* End XCConfigurationList section */\n')

out = '// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {\n\t};\n\tobjectVersion = 77;\n\tobjects = {\n\n' + ''.join(O) + f'\t}};\n\trootObject = {PROJ_ID} /* Project object */;\n}}\n'
here = os.path.dirname(os.path.abspath(__file__))
path = os.path.join(here, '..', 'Nocta.xcodeproj', 'project.pbxproj')
open(path, 'w').write(out)
print('écrit :', os.path.normpath(path))

# Schéma partagé : indispensable pour Xcode Cloud (il ne voit que les schémas partagés)
ref = f'''<BuildableReference
               BuildableIdentifier = "primary"
               BlueprintIdentifier = "{oid('T_Nocta')}"
               BuildableName = "Nocta.app"
               BlueprintName = "Nocta"
               ReferencedContainer = "container:Nocta.xcodeproj">
            </BuildableReference>'''
SCHEME = f'''<?xml version="1.0" encoding="UTF-8"?>
<Scheme
   LastUpgradeVersion = "1600"
   version = "1.7">
   <BuildAction
      parallelizeBuildables = "YES"
      buildImplicitDependencies = "YES">
      <BuildActionEntries>
         <BuildActionEntry
            buildForTesting = "YES"
            buildForRunning = "YES"
            buildForProfiling = "YES"
            buildForArchiving = "YES"
            buildForAnalyzing = "YES">
            {ref}
         </BuildActionEntry>
      </BuildActionEntries>
   </BuildAction>
   <TestAction
      buildConfiguration = "Debug"
      selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB"
      selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB"
      shouldUseLaunchSchemeArgsEnv = "YES">
   </TestAction>
   <LaunchAction
      buildConfiguration = "Debug"
      selectedDebuggerIdentifier = "Xcode.DebuggerFoundation.Debugger.LLDB"
      selectedLauncherIdentifier = "Xcode.DebuggerFoundation.Launcher.LLDB"
      launchStyle = "0"
      useCustomWorkingDirectory = "NO"
      ignoresPersistentStateOnLaunch = "NO"
      debugDocumentVersioning = "YES"
      debugServiceExtension = "internal"
      allowLocationSimulation = "YES">
      <BuildableProductRunnable
         runnableDebuggingMode = "0">
         {ref}
      </BuildableProductRunnable>
   </LaunchAction>
   <ProfileAction
      buildConfiguration = "Release"
      shouldUseLaunchSchemeArgsEnv = "YES"
      savedToolIdentifier = ""
      useCustomWorkingDirectory = "NO"
      debugDocumentVersioning = "YES">
      <BuildableProductRunnable
         runnableDebuggingMode = "0">
         {ref}
      </BuildableProductRunnable>
   </ProfileAction>
   <AnalyzeAction
      buildConfiguration = "Debug">
   </AnalyzeAction>
   <ArchiveAction
      buildConfiguration = "Release"
      revealArchiveInOrganizer = "YES">
   </ArchiveAction>
</Scheme>
'''
sdir = os.path.join(here, '..', 'Nocta.xcodeproj', 'xcshareddata', 'xcschemes')
os.makedirs(sdir, exist_ok=True)
spath = os.path.join(sdir, 'Nocta.xcscheme')
open(spath, 'w').write(SCHEME)
print('écrit :', os.path.normpath(spath))
