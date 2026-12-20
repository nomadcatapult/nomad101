# Three.js r187

Three.js is distributed under the accompanying [MIT license](LICENSE).

- Source package `https://registry.npmjs.org/three/-/three-0.187.0.tgz`
- Package integrity `sha512-Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA==`

`three.core.js`, `three.module.js` and `three.webgpu.js` are verbatim files from the build directory of this package.

`three.tsl.js` includes two local changes marked Nomad101. For the mobile desk's depth-only PCF shadows, the unused colour attachment uses R8 when transmitted shadows are disabled. After filtering the static journal-brass-studio environment, the PMREM generator releases its temporary cubemap. Review both changes against upstream internals when upgrading.
