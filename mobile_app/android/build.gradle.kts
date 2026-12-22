allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

// On Windows, OneDrive syncing locks intermediate plugin .class / Kotlin snapshot / manifest files inside mobile_app/build.
// Route plugin subproject builds to a local non-synced directory while keeping :app inside mobile_app/build for Flutter CLI.
val localBuildBasePath: String? = System.getenv("LOCALAPPDATA")?.takeIf { it.isNotBlank() }
    ?: System.getProperty("java.io.tmpdir")?.takeIf { it.isNotBlank() }

subprojects {
    if (project.name == "app" || localBuildBasePath == null) {
        val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
        project.layout.buildDirectory.value(newSubprojectBuildDir)
    } else {
        project.layout.buildDirectory.set(file("$localBuildBasePath/dolsyx_android_build/${project.name}"))
    }
}
subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
