#version 450
// Zaman Games CRT filter: soft horizontal scanlines on top of linear sampling. MIT.
layout(push_constant) uniform Push {
  vec4 SourceSize;
  vec4 OriginalSize;
  vec4 OutputSize;
  uint FrameCount;
} params;

layout(std140, set = 0, binding = 0) uniform UBO {
  mat4 MVP;
} global;

#pragma stage vertex
layout(location = 0) in vec4 Position;
layout(location = 1) in vec2 TexCoord;
layout(location = 0) out vec2 vTexCoord;
void main() {
  gl_Position = global.MVP * Position;
  vTexCoord = TexCoord;
}

#pragma stage fragment
layout(location = 0) in vec2 vTexCoord;
layout(location = 0) out vec4 FragColor;
layout(set = 0, binding = 2) uniform sampler2D Source;
void main() {
  vec3 c = texture(Source, vTexCoord).rgb;
  float line = 0.5 + 0.5 * sin(vTexCoord.y * params.SourceSize.y * 6.2831853 - 1.5707963);
  float s = mix(0.6, 1.0, line);
  FragColor = vec4(min(c * s * 1.12, vec3(1.0)), 1.0);
}
