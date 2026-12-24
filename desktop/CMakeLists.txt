# T3 Pet for macOS and Windows. Linux uses Quickshell and install.sh instead.
cmake_minimum_required(VERSION 3.24)
file(STRINGS ${CMAKE_CURRENT_SOURCE_DIR}/../VERSION PET_VERSION LIMIT_COUNT 1)
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/../VERSION)
project(t3-pet VERSION ${PET_VERSION} LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)
if(NOT CMAKE_BUILD_TYPE)
    set(CMAKE_BUILD_TYPE Release)
endif()

set(NODE "" CACHE FILEPATH "The Node to put in the app, from get-deps.mjs")
find_package(Qt6 6.8 REQUIRED COMPONENTS Quick Svg Network)

set(PET ${CMAKE_CURRENT_SOURCE_DIR}/..)
add_executable(t3-pet WIN32 src/main.cpp src/quickshell.cpp src/quickshell.h src/platform.h)
target_link_libraries(t3-pet PRIVATE Qt6::Quick Qt6::Svg Qt6::Network)
target_compile_options(t3-pet PRIVATE -Wall -Wextra)

option(TESTING "Let test commands drive the pet" OFF)
if(TESTING)
    target_sources(t3-pet PRIVATE src/testing.cpp src/testing.h)
    target_compile_definitions(t3-pet PRIVATE T3_PET_TESTING)
endif()

if(APPLE)
    enable_language(OBJCXX)
    target_sources(t3-pet PRIVATE src/platform_mac.mm)
    target_link_libraries(t3-pet PRIVATE "-framework AppKit")
    set_target_properties(t3-pet PROPERTIES MACOSX_BUNDLE ON MACOSX_BUNDLE_INFO_PLIST ${CMAKE_CURRENT_SOURCE_DIR}/Info.plist)
    target_sources(t3-pet PRIVATE t3-pet.icns)
    set_source_files_properties(t3-pet.icns PROPERTIES MACOSX_PACKAGE_LOCATION Resources)
    set(CONTENTS $<TARGET_BUNDLE_CONTENT_DIR:t3-pet>)
    set(RESOURCES ${CONTENTS}/Resources/pet)
    set(NODE_TARGET ${CONTENTS}/Helpers/node)
    set(INSTALLER ${CMAKE_CURRENT_SOURCE_DIR}/install-mac.sh)
elseif(WIN32)
    enable_language(RC)
    string(REPLACE "." "," RC_VERSION "${PROJECT_VERSION},0")
    configure_file(src/t3-pet.rc.in t3-pet.rc @ONLY)
    target_sources(t3-pet PRIVATE src/platform_win.cpp ${CMAKE_CURRENT_BINARY_DIR}/t3-pet.rc)
    set(INSTALLER ${CMAKE_CURRENT_SOURCE_DIR}/install-windows.ps1)
    set(RESOURCES $<TARGET_FILE_DIR:t3-pet>/pet)
    set(NODE_TARGET $<TARGET_FILE_DIR:t3-pet>/node.exe)
else()
    target_sources(t3-pet PRIVATE src/platform_other.cpp)
    set(RESOURCES $<TARGET_FILE_DIR:t3-pet>/pet)
endif()

# The pet itself: the same files Quickshell runs on Linux.
add_custom_target(pet-files ALL
    COMMAND ${CMAKE_COMMAND} -E rm -rf ${RESOURCES}
    COMMAND ${CMAKE_COMMAND} -E make_directory ${RESOURCES}
    COMMAND ${CMAKE_COMMAND} -E copy ${PET}/shell.qml ${PET}/LICENSE ${PET}/VERSION ${INSTALLER} ${RESOURCES}
    COMMAND ${CMAKE_COMMAND} -E copy_directory ${PET}/ui ${RESOURCES}/ui
    COMMAND ${CMAKE_COMMAND} -E copy_directory ${PET}/backend ${RESOURCES}/backend
    COMMAND ${CMAKE_COMMAND} -E copy_directory ${PET}/emotes ${RESOURCES}/emotes
    COMMAND ${CMAKE_COMMAND} -E copy_directory ${PET}/icons ${RESOURCES}/icons
    COMMAND ${CMAKE_COMMAND} -E copy_directory ${PET}/pets ${RESOURCES}/pets
    COMMAND ${CMAKE_COMMAND} -E copy ${CMAKE_CURRENT_SOURCE_DIR}/qmldir ${RESOURCES}/ui/qmldir
    VERBATIM)
add_dependencies(pet-files t3-pet)
if(NODE)
    cmake_path(GET NODE_TARGET PARENT_PATH NODE_FOLDER)
    add_custom_command(TARGET pet-files POST_BUILD
        COMMAND ${CMAKE_COMMAND} -E make_directory ${NODE_FOLDER}
        COMMAND ${CMAKE_COMMAND} -E copy ${NODE} ${NODE_TARGET}
        VERBATIM)
endif()
