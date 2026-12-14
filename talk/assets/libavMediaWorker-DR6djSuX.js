(function(){"use strict";const qt=`#version 300 es
precision highp float;
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`,Kt=`#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex0;
uniform sampler2D u_tex1;
uniform sampler2D u_tex2;
uniform int u_is16Bit;
uniform int u_isBigEndian;
uniform float u_maxVal;
uniform int u_isRgb;
uniform int u_fullRange;
uniform int u_colorMatrix; // 0 = BT.709, 1 = BT.601, 2 = BT.2020
uniform int u_hdrMode;     // 0 = SDR, 1 = PQ (ST.2084), 2 = HLG
uniform vec2 u_uvMaxY;
uniform vec2 u_uvMaxC;

float readSample(sampler2D tex, vec2 uv) {
  vec4 s = texture(tex, uv);
  if (u_is16Bit == 0) {
    return s.r;
  }
  float lo = u_isBigEndian == 1 ? s.g : s.r;
  float hi = u_isBigEndian == 1 ? s.r : s.g;
  return clamp((lo * 255.0 + hi * 65280.0) / u_maxVal, 0.0, 1.0);
}

vec3 pqToLinear(vec3 v) {
  const float m1 = 0.1593017578125;
  const float m2 = 78.84375;
  const float c1 = 0.8359375;
  const float c2 = 18.8515625;
  const float c3 = 18.6875;
  vec3 vp = pow(max(v, vec3(0.0)), vec3(1.0 / m2));
  vec3 num = max(vp - c1, vec3(0.0));
  vec3 den = max(c2 - c3 * vp, vec3(1e-6));
  // 10000 nits normalized to ~203 nits SDR reference white (~49.26 -> scaled nicely to ~12x)
  return pow(num / den, vec3(1.0 / m1)) * 12.0;
}

vec3 hlgToLinear(vec3 v) {
  const float a = 0.17883277;
  const float b = 0.28466892;
  const float c = 0.55991073;
  vec3 lo = (v * v) / 3.0;
  vec3 hi = (exp((v - c) / a) + b) / 12.0;
  return mix(lo, hi, step(vec3(0.5), v)) * 2.5;
}

vec3 bt2020ToBt709(vec3 rgb) {
  mat3 m = mat3(
     1.6605, -0.1246, -0.0182,
    -0.5876,  1.1329, -0.1006,
    -0.0728, -0.0083,  1.1187
  );
  return max(m * rgb, vec3(0.0));
}

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 linearToSrgb(vec3 lin) {
  vec3 lo = lin * 12.92;
  vec3 hi = 1.055 * pow(max(lin, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), lin));
}

void main() {
  vec2 uvY = min(v_uv, u_uvMaxY);
  vec2 uvC = min(v_uv, u_uvMaxC);

  vec3 rgb;
  if (u_isRgb == 1) {
    // FFmpeg planar RGB (GBRP) stores G=plane0, B=plane1, R=plane2
    float g = readSample(u_tex0, uvY);
    float b = readSample(u_tex1, uvY);
    float r = readSample(u_tex2, uvY);
    rgb = vec3(r, g, b);
  } else {
    float y = readSample(u_tex0, uvY);
    float u = readSample(u_tex1, uvC);
    float v = readSample(u_tex2, uvC);

    if (u_fullRange == 0) {
      y = (y - 16.0 / 255.0) * (255.0 / 219.0);
      u = (u - 128.0 / 255.0) * (255.0 / 224.0);
      v = (v - 128.0 / 255.0) * (255.0 / 224.0);
    } else {
      u -= 0.5;
      v -= 0.5;
    }

    if (u_colorMatrix == 1) {
      // BT.601
      rgb = vec3(
        y + 1.40200 * v,
        y - 0.34414 * u - 0.71414 * v,
        y + 1.77200 * u
      );
    } else if (u_colorMatrix == 2) {
      // BT.2020
      rgb = vec3(
        y + 1.47460 * v,
        y - 0.16455 * u - 0.57135 * v,
        y + 1.88140 * u
      );
    } else {
      // BT.709 (default HD)
      rgb = vec3(
        y + 1.57480 * v,
        y - 0.18732 * u - 0.46812 * v,
        y + 1.85560 * u
      );
    }
    rgb = clamp(rgb, 0.0, 1.0);
  }

  if (u_hdrMode == 1) {
    vec3 lin = pqToLinear(rgb);
    if (u_colorMatrix == 2) lin = bt2020ToBt709(lin);
    rgb = linearToSrgb(acesToneMap(lin));
  } else if (u_hdrMode == 2) {
    vec3 lin = hlgToLinear(rgb);
    if (u_colorMatrix == 2) lin = bt2020ToBt709(lin);
    rgb = linearToSrgb(acesToneMap(lin));
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`,zt=`
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`,jt=`
precision highp float;
varying vec2 v_uv;

uniform sampler2D u_tex0;
uniform sampler2D u_tex1;
uniform sampler2D u_tex2;
uniform int u_is16Bit;
uniform int u_isBigEndian;
uniform float u_maxVal;
uniform int u_isRgb;
uniform int u_fullRange;
uniform int u_colorMatrix;
uniform int u_hdrMode;
uniform vec2 u_uvMaxY;
uniform vec2 u_uvMaxC;

float readSample(sampler2D tex, vec2 uv) {
  vec4 s = texture2D(tex, uv);
  if (u_is16Bit == 0) {
    return s.r;
  }
  // WebGL1 LUMINANCE_ALPHA stores byte0 in .r/.g/.b and byte1 in .a
  float lo = u_isBigEndian == 1 ? s.a : s.r;
  float hi = u_isBigEndian == 1 ? s.r : s.a;
  return clamp((lo * 255.0 + hi * 65280.0) / u_maxVal, 0.0, 1.0);
}

vec3 pqToLinear(vec3 v) {
  float m1 = 0.1593017578125;
  float m2 = 78.84375;
  float c1 = 0.8359375;
  float c2 = 18.8515625;
  float c3 = 18.6875;
  vec3 vp = pow(max(v, vec3(0.0)), vec3(1.0 / m2));
  vec3 num = max(vp - c1, vec3(0.0));
  vec3 den = max(c2 - c3 * vp, vec3(1e-6));
  return pow(num / den, vec3(1.0 / m1)) * 12.0;
}

vec3 hlgToLinear(vec3 v) {
  float a = 0.17883277;
  float b = 0.28466892;
  float c = 0.55991073;
  vec3 lo = (v * v) / 3.0;
  vec3 hi = (exp((v - c) / a) + b) / 12.0;
  return mix(lo, hi, step(vec3(0.5), v)) * 2.5;
}

vec3 bt2020ToBt709(vec3 rgb) {
  mat3 m = mat3(
     1.6605, -0.1246, -0.0182,
    -0.5876,  1.1329, -0.1006,
    -0.0728, -0.0083,  1.1187
  );
  return max(m * rgb, vec3(0.0));
}

vec3 acesToneMap(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 linearToSrgb(vec3 lin) {
  vec3 lo = lin * 12.92;
  vec3 hi = 1.055 * pow(max(lin, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), lin));
}

void main() {
  vec2 uvY = min(v_uv, u_uvMaxY);
  vec2 uvC = min(v_uv, u_uvMaxC);

  vec3 rgb;
  if (u_isRgb == 1) {
    float g = readSample(u_tex0, uvY);
    float b = readSample(u_tex1, uvY);
    float r = readSample(u_tex2, uvY);
    rgb = vec3(r, g, b);
  } else {
    float y = readSample(u_tex0, uvY);
    float u = readSample(u_tex1, uvC);
    float v = readSample(u_tex2, uvC);

    if (u_fullRange == 0) {
      y = (y - 16.0 / 255.0) * (255.0 / 219.0);
      u = (u - 128.0 / 255.0) * (255.0 / 224.0);
      v = (v - 128.0 / 255.0) * (255.0 / 224.0);
    } else {
      u -= 0.5;
      v -= 0.5;
    }

    if (u_colorMatrix == 1) {
      rgb = vec3(
        y + 1.40200 * v,
        y - 0.34414 * u - 0.71414 * v,
        y + 1.77200 * u
      );
    } else if (u_colorMatrix == 2) {
      rgb = vec3(
        y + 1.47460 * v,
        y - 0.16455 * u - 0.57135 * v,
        y + 1.88140 * u
      );
    } else {
      rgb = vec3(
        y + 1.57480 * v,
        y - 0.18732 * u - 0.46812 * v,
        y + 1.85560 * u
      );
    }
    rgb = clamp(rgb, 0.0, 1.0);
  }

  if (u_hdrMode == 1) {
    vec3 lin = pqToLinear(rgb);
    if (u_colorMatrix == 2) lin = bt2020ToBt709(lin);
    rgb = linearToSrgb(acesToneMap(lin));
  } else if (u_hdrMode == 2) {
    vec3 lin = hlgToLinear(rgb);
    if (u_colorMatrix == 2) lin = bt2020ToBt709(lin);
    rgb = linearToSrgb(acesToneMap(lin));
  }

  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`;class $t{constructor(e){this.gl=null,this.isWebGL2=!1,this.program=null,this.quadBuf=null,this.textures=[null,null,null],this.uniforms=null,this.texDims=[{w:0,h:0,is16:!1},{w:0,h:0,is16:!1},{w:0,h:0,is16:!1}],this.scratchPlane=null,this.ctx2d=null,this.imageData2d=null,this.contextLost=!1,this.destroyed=!1,this.handleContextLost=a=>{a.preventDefault(),this.contextLost=!0},this.handleContextRestored=()=>{this.destroyed||(this.contextLost=!1,this.texDims=[{w:0,h:0,is16:!1},{w:0,h:0,is16:!1},{w:0,h:0,is16:!1}],this.initWebGL())},this.maxRenderHeight=0,this.canvas=e,typeof this.canvas.addEventListener=="function"&&(this.canvas.addEventListener("webglcontextlost",this.handleContextLost,!1),this.canvas.addEventListener("webglcontextrestored",this.handleContextRestored,!1)),this.initWebGL()?this.backendName=this.isWebGL2?"webgl2":"webgl1":(this.ctx2d=this.canvas.getContext("2d",{alpha:!1}),this.backendName="canvas2d")}initWebGL(){const e={alpha:!1,antialias:!1,depth:!1,stencil:!1,desynchronized:!1,powerPreference:"high-performance",preserveDrawingBuffer:!0};let a=null;try{a=this.canvas.getContext("webgl2",e),a?this.isWebGL2=!0:(a=this.canvas.getContext("webgl",e)||this.canvas.getContext("experimental-webgl",e),this.isWebGL2=!1)}catch{a=null}if(!a)return!1;this.gl=a;const r=this.isWebGL2?qt:zt,c=this.isWebGL2?Kt:jt,i=this.compileShader(a,a.VERTEX_SHADER,r),l=this.compileShader(a,a.FRAGMENT_SHADER,c);if(!i||!l)return i&&a.deleteShader(i),l&&a.deleteShader(l),!1;const o=a.createProgram();if(!o)return!1;if(a.attachShader(o,i),a.attachShader(o,l),a.linkProgram(o),a.deleteShader(i),a.deleteShader(l),!a.getProgramParameter(o,a.LINK_STATUS))return console.warn("WebGLYuvRenderer shader link failed:",a.getProgramInfoLog(o)),a.deleteProgram(o),!1;this.program=o,a.useProgram(o);const s=a.createBuffer();if(!s)return!1;this.quadBuf=s,a.bindBuffer(a.ARRAY_BUFFER,s),a.bufferData(a.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),a.STATIC_DRAW);const f=a.getAttribLocation(o,"a_pos");a.enableVertexAttribArray(f),a.vertexAttribPointer(f,2,a.FLOAT,!1,0,0);for(let u=0;u<3;u++){const h=a.createTexture();this.textures[u]=h,a.activeTexture(a.TEXTURE0+u),a.bindTexture(a.TEXTURE_2D,h),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_S,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MIN_FILTER,a.LINEAR),a.texParameteri(a.TEXTURE_2D,a.TEXTURE_MAG_FILTER,a.LINEAR)}return this.uniforms={u_tex0:a.getUniformLocation(o,"u_tex0"),u_tex1:a.getUniformLocation(o,"u_tex1"),u_tex2:a.getUniformLocation(o,"u_tex2"),u_is16Bit:a.getUniformLocation(o,"u_is16Bit"),u_isBigEndian:a.getUniformLocation(o,"u_isBigEndian"),u_maxVal:a.getUniformLocation(o,"u_maxVal"),u_isRgb:a.getUniformLocation(o,"u_isRgb"),u_fullRange:a.getUniformLocation(o,"u_fullRange"),u_colorMatrix:a.getUniformLocation(o,"u_colorMatrix"),u_hdrMode:a.getUniformLocation(o,"u_hdrMode"),u_uvMaxY:a.getUniformLocation(o,"u_uvMaxY"),u_uvMaxC:a.getUniformLocation(o,"u_uvMaxC")},a.uniform1i(this.uniforms.u_tex0,0),a.uniform1i(this.uniforms.u_tex1,1),a.uniform1i(this.uniforms.u_tex2,2),a.pixelStorei(a.UNPACK_ALIGNMENT,1),!0}compileShader(e,a,r){const c=e.createShader(a);return c?(e.shaderSource(c,r),e.compileShader(c),e.getShaderParameter(c,e.COMPILE_STATUS)?c:(console.warn("WebGLYuvRenderer shader compile error:",e.getShaderInfoLog(c)),e.deleteShader(c),null)):null}setMaxRenderHeight(e){this.maxRenderHeight=Number.isFinite(e)&&e>0?Math.round(e):0}render(e){if(this.destroyed||this.contextLost||!e.width||!e.height||e.layout.length<3)return;let a=e.width,r=e.height;if(this.gl&&this.maxRenderHeight>0&&e.height>this.maxRenderHeight){const c=this.maxRenderHeight/e.height;a=Math.max(2,Math.round(e.width*c/2)*2),r=Math.max(2,Math.round(this.maxRenderHeight/2)*2)}(this.canvas.width!==a||this.canvas.height!==r)&&(this.canvas.width=a,this.canvas.height=r),this.gl&&this.program&&this.uniforms?this.renderWebGL(e):this.ctx2d&&this.renderCanvas2D(e)}uploadPlane(e,a,r,c,i,l,o){const s=this.gl,f=this.textures[e];if(!f||i<=0||l<=0||c<=0||r<0||r>=a.byteLength)return!1;const u=o?2:1,h=i*u;if(c<h)return!1;const w=a.byteLength-r,p=w>=h?1+Math.floor((w-h)/c):0,m=Math.min(l,p);if(m<=0)return!1;s.activeTexture(s.TEXTURE0+e),s.bindTexture(s.TEXTURE_2D,f),s.pixelStorei(s.UNPACK_ALIGNMENT,1);const _=o?s.NEAREST:s.LINEAR;s.texParameteri(s.TEXTURE_2D,s.TEXTURE_MIN_FILTER,_),s.texParameteri(s.TEXTURE_2D,s.TEXTURE_MAG_FILTER,_);const b=this.texDims[e],v=b.w!==i||b.h!==m||b.is16!==o;if(this.isWebGL2){const d=s,ke=o?d.RG8:d.R8,T=o?d.RG:d.RED;if(v){if(b.w>0&&b.h>0){d.deleteTexture(f);const g=d.createTexture();if(!g)return!1;this.textures[e]=g,d.bindTexture(d.TEXTURE_2D,g),d.texParameteri(d.TEXTURE_2D,d.TEXTURE_WRAP_S,d.CLAMP_TO_EDGE),d.texParameteri(d.TEXTURE_2D,d.TEXTURE_WRAP_T,d.CLAMP_TO_EDGE),d.texParameteri(d.TEXTURE_2D,d.TEXTURE_MIN_FILTER,_),d.texParameteri(d.TEXTURE_2D,d.TEXTURE_MAG_FILTER,_)}d.texStorage2D(d.TEXTURE_2D,1,ke,i,m),b.w=i,b.h=m,b.is16=o}if(c%u===0){const g=c/u,Y=r+(m-1)*c+h,ee=a.subarray(r,Math.min(a.byteLength,Y));d.pixelStorei(d.UNPACK_ROW_LENGTH,g===i?0:g),d.texSubImage2D(d.TEXTURE_2D,0,0,0,i,m,T,d.UNSIGNED_BYTE,ee),d.pixelStorei(d.UNPACK_ROW_LENGTH,0)}else{const g=this.packRows(a,r,c,h,m);d.pixelStorei(d.UNPACK_ROW_LENGTH,0),d.texSubImage2D(d.TEXTURE_2D,0,0,0,i,m,T,d.UNSIGNED_BYTE,g)}return!0}const C=o?s.LUMINANCE_ALPHA:s.LUMINANCE,E=C,P=c===h?a.subarray(r,r+h*m):this.packRows(a,r,c,h,m);return v?(s.texImage2D(s.TEXTURE_2D,0,C,i,m,0,E,s.UNSIGNED_BYTE,P),b.w=i,b.h=m,b.is16=o):s.texSubImage2D(s.TEXTURE_2D,0,0,0,i,m,E,s.UNSIGNED_BYTE,P),!0}packRows(e,a,r,c,i){const l=c*i;(!this.scratchPlane||this.scratchPlane.byteLength<l)&&(this.scratchPlane=new Uint8Array(l));const o=this.scratchPlane;for(let s=0;s<i;s++){const f=a+s*r;o.set(e.subarray(f,f+c),s*c)}return o.subarray(0,l)}renderWebGL(e){const a=this.gl,r=this.uniforms,c=e.width,i=e.height,l=Math.max(1,c+(1<<e.log2ChromaW)-1>>e.log2ChromaW),o=Math.max(1,i+(1<<e.log2ChromaH)-1>>e.log2ChromaH),s=Math.max(8,Math.min(16,e.bitDepth||8)),f=s>8,u=(1<<s)-1;a.viewport(0,0,this.canvas.width,this.canvas.height),a.useProgram(this.program);const h=this.uploadPlane(0,e.data,e.layout[0].offset,e.layout[0].stride,c,i,f),w=this.uploadPlane(1,e.data,e.layout[1].offset,e.layout[1].stride,e.isRgb?c:l,e.isRgb?i:o,f),p=this.uploadPlane(2,e.data,e.layout[2].offset,e.layout[2].stride,e.isRgb?c:l,e.isRgb?i:o,f);if(!h||!w||!p)return;let m=0;e.colorSpace===5||e.colorSpace===6?m=1:e.colorSpace===9||e.colorSpace===10||e.colorPrimaries===9?m=2:!e.colorSpace&&i<=576&&(m=1);let _=0;e.colorTrc===16?_=1:e.colorTrc===18&&(_=2);const b=e.colorRange===2?1:0;a.uniform1i(r.u_is16Bit,f?1:0),a.uniform1i(r.u_isBigEndian,e.isBigEndian?1:0),a.uniform1f(r.u_maxVal,u),a.uniform1i(r.u_isRgb,e.isRgb?1:0),a.uniform1i(r.u_fullRange,b),a.uniform1i(r.u_colorMatrix,m),a.uniform1i(r.u_hdrMode,_),a.uniform2f(r.u_uvMaxY,(c-.5)/c,(i-.5)/i),a.uniform2f(r.u_uvMaxC,(l-.5)/l,(o-.5)/o),a.drawArrays(a.TRIANGLE_STRIP,0,4)}renderCanvas2D(e){const a=this.ctx2d;if(!a)return;const r=e.width,c=e.height;(!this.imageData2d||this.imageData2d.width!==r||this.imageData2d.height!==c)&&(this.imageData2d=a.createImageData(r,c));const i=this.imageData2d.data,l=Math.max(8,Math.min(16,e.bitDepth||8)),o=l>8,s=l-8,f=e.layout[0].offset,u=e.layout[0].stride,h=e.layout[1].offset,w=e.layout[1].stride,p=e.layout[2].offset,m=e.layout[2].stride,_=e.log2ChromaW,b=e.log2ChromaH,v=e.data;let C=0;for(let E=0;E<c;E++){const P=E>>b,d=f+E*u,ke=h+P*w,T=p+P*m;for(let U=0;U<r;U++){const g=U>>_;let Y,ee,Me;if(o){const Ot=d+(U<<1),Xt=ke+(g<<1),Yt=T+(g<<1);Y=(v[Ot]|v[Ot+1]<<8)>>s&255,ee=(v[Xt]|v[Xt+1]<<8)>>s&255,Me=(v[Yt]|v[Yt+1]<<8)>>s&255}else Y=v[d+U],ee=v[ke+g],Me=v[T+g];const Fe=Y-16,G=ee-128,A=Me-128;let pt=298*Fe+459*A+128>>8,gt=298*Fe-55*G-136*A+128>>8,vt=298*Fe+541*G+128>>8;i[C++]=pt<0?0:pt>255?255:pt,i[C++]=gt<0?0:gt>255?255:gt,i[C++]=vt<0?0:vt>255?255:vt,i[C++]=255}}a.putImageData(this.imageData2d,0,0)}clear(){this.destroyed||this.contextLost||(this.gl?(this.gl.clearColor(0,0,0,1),this.gl.clear(this.gl.COLOR_BUFFER_BIT)):this.ctx2d&&(this.ctx2d.fillStyle="#000",this.ctx2d.fillRect(0,0,this.canvas.width,this.canvas.height)))}destroy(){if(!this.destroyed){if(this.destroyed=!0,typeof this.canvas.removeEventListener=="function"&&(this.canvas.removeEventListener("webglcontextlost",this.handleContextLost,!1),this.canvas.removeEventListener("webglcontextrestored",this.handleContextRestored,!1)),this.gl){const e=this.gl;for(const a of this.textures)a&&e.deleteTexture(a);this.quadBuf&&e.deleteBuffer(this.quadBuf),this.program&&e.deleteProgram(this.program),this.gl=null}this.textures=[null,null,null],this.quadBuf=null,this.program=null,this.uniforms=null,this.scratchPlane=null,this.imageData2d=null,this.ctx2d=null}}}const Qt=0,Zt=1,Jt=2,ea=3,bt=8,ta=bt+0,aa=bt+2,Be=8,Ze=4,Je=8*1024*1024,ra=4*1024*1024,na=3.2,ia=1.8,et=8*1024*1024,Ue=2*1024*1024,tt=3,oa=2200,yt=5e3,sa=1800,x=self;let he=null,Ve=null,xt=0,St=performance.timeOrigin+performance.now(),at=1,wt=0,rt=!1,Mt=!1;function Ne(){const t=performance.timeOrigin+performance.now();if(he&&Ve){const a=Atomics.load(Ve,ta)===1,r=Atomics.load(Ve,aa)===1,c=he[Qt],i=he[Zt],l=he[Jt]||1,o=he[ea]||0,s=a?Math.max(0,(t-i)/1e3):0;return{isPlaying:a,userPaused:r,mediaTimeSec:c+s*l,playbackRate:l,audioBufferedSec:o}}const e=rt?Math.max(0,(t-St)/1e3):0;return{isPlaying:rt,userPaused:Mt,mediaTimeSec:xt+e*at,playbackRate:at,audioBufferedSec:wt}}const q=[];function ca(){q.length=0;for(let t=0;t<Be;t++){const e=new Uint8Array(new ArrayBuffer(0)),a={id:t,buf:e,sourceWidth:0,sourceHeight:0,sourceBitDepth:8,seekGen:0,inUse:!1,frame:{width:0,height:0,bitDepth:8,log2ChromaW:1,log2ChromaH:1,isRgb:!1,isBigEndian:!1,colorRange:1,colorSpace:1,colorTrc:1,colorPrimaries:1,data:e,layout:[{offset:0,stride:0},{offset:0,stride:0},{offset:0,stride:0}],ptsSec:0}};q.push(a)}}function Et(t){const e=q.pop();if(!e)return null;if(e.buf.byteLength<t){const a=Math.ceil(t*1.05);e.buf=new Uint8Array(new ArrayBuffer(a)),e.frame.data=e.buf}return e.inUse=!0,e}function me(t){t.inUse&&(t.inUse=!1,q.push(t),we())}function nt(){for(;M.length>0;){const t=M.shift();me(t)}}const Tt=[],Ge=typeof MessageChannel<"u"?new MessageChannel:null;Ge&&(Ge.port1.onmessage=()=>{const t=Tt.shift();t&&t()});function At(){return Ge?new Promise(t=>{Tt.push(t),Ge.port2.postMessage(null)}):new Promise(t=>setTimeout(t,0))}let n=null,_e=null,ue=!1,ie=1,I=null,oe=!1,H=0,Ie=0,S=null,D=null,k=0,j=0,te=0,se=0,it=0,ot=0,Ee=!1,Rt=!1,st="input.mkv",K=0,We=null,L=0,y=!1,$=!1,ct=!1,ce=!1,F=!1,fe=0,N=null,He=!0,de=!1,pe=!1,le=0,Oe=0,Ct=new Map,ae={range:1,space:1,trc:1,primaries:1},Q=1,re=1e3,Xe=1,Ye=48e3,qe=0,Te=0,O=0,Ae=0,Re=0,ge=0,ve=0,be=0;const R=[];let z=0;const M=[];let Ce=!1,lt=!1,De=!1,Ke=!1,ye=0,ze=null,Dt=0,ut=0,Le=0,ft=0,Lt=0,dt=0,ht=0,mt=8,X=-1,B=null,V=-1,W=null,ne=-1,xe=null,la=1;const Pe=new Map;function Pt(t,e){if(t>=K)return Promise.resolve(new Uint8Array(0));const a=Math.min(K-t,Math.max(1,e));return We?We.slice(t,t+a).arrayBuffer().then(r=>new Uint8Array(r)):new Promise((r,c)=>{const i=la++;Pe.set(i,{resolve:r,reject:c}),x.postMessage({type:"read-request",reqId:i,offset:t,length:a})})}function je(t){if(y||t>=K||z>=Je||W&&V>=0&&t>=V&&t<V+W.byteLength||ne===t)return;ne=t;const e=Math.min(K-t,et);xe=Pt(t,e).then(a=>{!y&&ne===t&&(V=t,W=a)}).catch(()=>{}).finally(()=>{ne===t&&(ne=-1,xe=null)})}async function ua(t,e){if(t>=K)return new Uint8Array(0);const a=Math.min(K-t,Math.max(1,e));if(B&&X>=0&&t>=X&&t+a<=X+B.byteLength){const i=t-X;i>=B.byteLength*.45&&je(X+B.byteLength);const l=Math.min(B.byteLength-i,Math.max(a,Ue));return B.subarray(i,i+l)}if(W&&V>=0&&t>=V&&t+a<=V+W.byteLength){X=V,B=W,V=-1,W=null;const i=t-X;je(X+B.byteLength);const l=Math.min(B.byteLength-i,Math.max(a,Ue));return B.subarray(i,i+l)}if(xe&&ne>=0&&t>=ne&&t+a<=Math.min(K,ne+et)&&(await xe,W&&V>=0&&t>=V&&t+a<=V+W.byteLength)){X=V,B=W,V=-1,W=null;const i=t-X;je(X+B.byteLength);const l=Math.min(B.byteLength-i,Math.max(a,Ue));return B.subarray(i,i+l)}const r=Math.min(K-t,Math.max(a,et)),c=await Pt(t,r);return X=t,B=c,t+c.byteLength<K&&je(t+c.byteLength),c.subarray(0,Math.min(c.byteLength,Math.max(a,Ue)))}function $e(t,e,a,r){return typeof t=="number"&&typeof e=="number"&&t>0&&e>0?[t,e]:[a>0?a:1,r>0?r:1e3]}function Z(t,e,a,r){if(t==null||!r)return NaN;if((e===-2147483648||e===2147483648)&&t===0)return NaN;let c;return e==null||e===0&&t<0?c=t:c=(t>>>0)+e*4294967296,Number.isFinite(c)?c*a/r:NaN}function kt(t){const e=Number.isFinite(t)?Math.trunc(t):0,a=Math.floor(e/4294967296);return[e-a*4294967296>>>0|0,a|0]}function Ft(t){const e=Ct.get(t);if(e)return e;let a={bitDepth:8,log2ChromaW:1,log2ChromaH:1,isRgb:!1,isBigEndian:!1};try{const r=n.av_pix_fmt_desc_get(t);if(r){const c=n.AVPixFmtDescriptor_comp_depth?n.AVPixFmtDescriptor_comp_depth(r,0):8,i=n.AVPixFmtDescriptor_log2_chroma_w?n.AVPixFmtDescriptor_log2_chroma_w(r):1,l=n.AVPixFmtDescriptor_log2_chroma_h?n.AVPixFmtDescriptor_log2_chroma_h(r):1,o=n.AVPixFmtDescriptor_flags?n.AVPixFmtDescriptor_flags(r):0;a={bitDepth:c>=8&&c<=16?c:8,log2ChromaW:i>=0&&i<=2?i:1,log2ChromaH:l>=0&&l<=2?l:1,isRgb:!!(o&32),isBigEndian:!!(o&1)}}}catch{}return Ct.set(t,a),a}function Qe(t){const e=Math.max(0,Math.min(tt,t|0));if(O=e,!n||!k||typeof n.av_opt_set!="function")return;const a=e>=2?"all":e>=1?"noref":"default",r=e>=2?"noref":"default",c=e>=3?"noref":"default",i=e>=1?"+fast":"-fast";try{n.av_opt_set(k,"skip_loop_filter",a,0)}catch{}try{n.av_opt_set(k,"skip_idct",r,0)}catch{}try{n.av_opt_set(k,"skip_frame",c,0)}catch{}try{n.av_opt_set(k,"flags2",i,0)}catch{}}function fa(t){const e=Math.max(1,t.channels||1),a=t.nb_samples||0,r=t.format;if(!a||!t.data)return null;const c=[];if(r>=5&&Array.isArray(t.data))for(let i=0;i<e;i++){const l=t.data[i];if(l)if(r===8&&l instanceof Float32Array)typeof SharedArrayBuffer<"u"&&l.buffer instanceof SharedArrayBuffer?c.push(new Float32Array(l)):c.push(l);else{const o=new Float32Array(a);if(r===5)for(let s=0;s<a;s++)o[s]=(l[s]-128)/128;else if(r===6)for(let s=0;s<a;s++)o[s]=l[s]/32768;else if(r===7)for(let s=0;s<a;s++)o[s]=l[s]/2147483648;else for(let s=0;s<a;s++)o[s]=l[s];c.push(o)}}else if(t.data&&t.data.length){const i=t.data,l=r===0?128:r===1?32768:r===2?2147483648:1,o=r===0?128:0;for(let s=0;s<e;s++){const f=new Float32Array(a);for(let u=0;u<a;u++)f[u]=(i[u*e+s]-o)/l;c.push(f)}}return c.length>0?c:null}const da=new Function("u","return import(u)");function ha(t){let e=t;return e=e.replace("function growMemViews(){if(wasmMemory.buffer!=HEAP8.buffer){updateMemoryViews()}}","function growMemViews(){if(wasmMemory.buffer!=HEAP8.buffer){updateMemoryViews()}}Module.growMemViews=growMemViews;"),e=e.replace("var pthreadPoolSize=navigator.hardwareConcurrency","var pthreadPoolSize=Math.min(4,Math.max(2,navigator.hardwareConcurrency||4))"),e=e.replace('function libavjs_wait_reader(fd){return Asyncify.handleAsync(function(){return new Promise(function(res){var name=""+fd;var waiters=Module.ff_reader_dev_waiters[name];if(!waiters)waiters=Module.ff_reader_dev_waiters[name]=[];waiters.push(res);postMessage({c:"libavjs_wait_reader",fd})})})}',"function libavjs_wait_reader(fd){return Asyncify.handleAsync(function(){return new Promise(function(res){var name=Module.fdName(fd);var waiters=Module.ff_reader_dev_waiters[name];if(!waiters)waiters=Module.ff_reader_dev_waiters[name]=[];waiters.push(res)})})}"),e.includes("Module.growMemViews=growMemViews;")&&(e=e.replace(/Module\.HEAPU8\b/g,"(growMemViews(),Module.HEAPU8)").replace(/Module\.HEAPU32\b/g,"(growMemViews(),Module.HEAPU32)")),e}async function Bt(t,e,a,r,c=0){let i=null;for(const l of t){let o=null;try{const s=`${l}/${a}`,[f,u]=await Promise.all([fetch(`${l}/${e}`),fetch(s)]);if(!f.ok)throw new Error(`HTTP ${f.status} loading ${e}`);if(!u.ok)throw new Error(`HTTP ${u.status} loading ${a}`);const[h,w]=await Promise.all([f.text(),u.arrayBuffer()]),p=r?ha(h):h;o=URL.createObjectURL(new Blob([p],{type:"text/javascript"}));const m=await da(o),_=m.default||m,b={wasmurl:s,wasmBinary:new Uint8Array(w)};r&&(b.mainScriptUrlOrBlob=o);const v=Promise.resolve(_(b));let C;if(c>0){let E=null;try{C=await Promise.race([v,new Promise((P,d)=>{E=setTimeout(()=>d(new Error(`Timed out initializing ${e}`)),c)})])}catch(P){throw v.then(d=>{try{d?.PThread?.terminateAllThreads?.()}catch{}}).catch(()=>{}),P}finally{E!==null&&clearTimeout(E)}}else C=await v;return r&&(_e&&URL.revokeObjectURL(_e),_e=o,o=null),C}catch(s){i=s}finally{o&&URL.revokeObjectURL(o)}}throw i||new Error(`Failed to load ${e}`)}async function ma(t,e,a,r,c){if(!!(r&&c)&&typeof self<"u"&&!!self.crossOriginIsolated&&typeof SharedArrayBuffer<"u"&&r&&c)try{const l=await Bt(t,r,c,!0,1e4);ue=!0;const o=typeof navigator<"u"&&navigator.hardwareConcurrency||4;return ie=Math.max(2,Math.min(3,o-1)),l}catch{ue=!1,ie=1}return ue=!1,ie=1,await Bt(t,e,a,!1,0)}async function _a(t,e){const a=n.avcodec_find_decoder(t);if(!a)throw new Error("Video decoder not found");const r=n.avcodec_alloc_context3(a);if(!r)throw new Error("Failed to allocate video AVCodecContext");if(n.avcodec_parameters_to_context(r,e)<0)throw n.avcodec_free_context_js(r),new Error("Failed to copy codecpar to video decoder context");if(typeof n.AVCodecContext_codec_id=="function"&&typeof n.AVCodecContext_codec_id_s=="function"&&n.AVCodecContext_codec_id(r)===0&&n.AVCodecContext_codec_id_s(r,t),n.AVCodecContext_time_base_s&&n.AVCodecContext_time_base_s(r,Q,re),ue&&ie>1&&typeof n.av_opt_set=="function")try{n.av_opt_set(r,"threads",String(ie),0),n.av_opt_set(r,"thread_type","frame+slice",0)}catch{}k=r,O>0&&Qe(O);let i=n.avcodec_open2(r,a,0);if(i&&typeof i.then=="function"&&(i=await i),i<0)throw n.avcodec_free_context_js(r),k=0,new Error(`avcodec_open2 failed: ${i}`);if(j=n.av_packet_alloc(),te=n.av_frame_alloc(),!j||!te)throw new Error("Failed to allocate AVPacket / AVFrame for video decoder")}function pa(){if(R.length<2)return R.length>0?.04:0;let t=1/0,e=-1/0;for(let a=0;a<R.length;a++){const r=R[a].ptsSec;Number.isFinite(r)&&(r<t&&(t=r),r>e&&(e=r))}return t<1/0&&e>t?e-t:R.length/24}function Se(){if(y||$||F||!n||!H)return!1;if(!de||N!==null&&!He)return!0;const t=Ne(),e=Rt&&t.audioBufferedSec<2.8;if(z>=Je)return e&&z<Je*1.4;const a=pa();return a>=na&&!e?!1:z<ra||a<ia||M.length<Ze||e}function J(){Ce||!Se()||ga()}async function ga(){if(Ce||y||$||F||!n||!H)return;Ce=!0;const t=L;try{for(;!y&&!F&&!$&&t===L&&Se();){const e=de?N!==null?786432:1048576:524288,[a,r]=await n.ff_read_frame_multi(H,Ie,{limit:e});if(y||t!==L||F)return;const c=a===-541478725||a===n.AVERROR_EOF||a<0&&a!==-6&&a!==-11,i=D&&r[D.index]||[];if(i.length>0||c&&Ee&&se){if(Ee&&se){const o=n.ff_decode_multi(se,it,ot,i,{fin:c,ignoreErrors:!0}),s=o&&typeof o.then=="function"?await o:o;if(y||t!==L||F)return;for(const f of s){const u=fa(f);if(!u)continue;const h=f.sample_rate||48e3,w=(f.nb_samples||u[0].length)/h,[p,m]=$e(f.time_base_num,f.time_base_den,Xe,Ye);let _=Z(f.best_effort_timestamp,f.best_effort_timestamphi,p,m);if(Number.isFinite(_)||(_=Z(f.pts,f.ptshi,p,m)),Number.isFinite(_)||(_=Te),_<0&&(_=0),Te=_+w,N!==null&&_+w<N-.04)continue;const b=u.map(v=>v.buffer);x.postMessage({type:"audio-pcm",seekGen:t,channels:u,sampleRate:h,ptsSec:_,durationSec:w},b)}}else if(i.length>0)for(const o of i){if(!o||!o.data||o.data.byteLength===0)continue;const[s,f]=$e(o.time_base_num,o.time_base_den,Xe,Ye);let u=Z(o.pts,o.ptshi,s,f);Number.isFinite(u)||(u=Z(o.dts,o.dtshi,s,f));let h=Z(o.duration,o.durationhi,s,f);if((!Number.isFinite(h)||h<=0)&&(h=1024/48e3),Number.isFinite(u)||(u=Te),u<0&&(u=0),Te=u+h,N!==null&&u+h<N-.15)continue;const p=!(typeof SharedArrayBuffer<"u"&&o.data.buffer instanceof SharedArrayBuffer)&&o.data.byteOffset===0&&o.data.byteLength===o.data.buffer.byteLength?o.data:new Uint8Array(o.data);x.postMessage({type:"audio-packet",seekGen:t,data:p,ptsSec:u,durationSec:h},[p.buffer])}}const l=S&&r[S.index]||[];for(let o=0;o<l.length;o++){const s=l[o];if(!s||!s.data)continue;const[f,u]=$e(s.time_base_num,s.time_base_den,Q,re);let h=Z(s.pts,s.ptshi,f,u);Number.isFinite(h)||(h=Z(s.dts,s.dtshi,f,u));const w=typeof s.flags=="number"?s.flags:0,p=s.data.byteLength||0;R.push({pkt:s,ptsSec:h,byteLength:p,isKey:(w&1)!==0,isDisposable:(w&16)!==0}),z+=p}c&&($=!0,x.postMessage({type:"demux-eof",seekGen:t})),we(),await At()}}catch(e){!y&&t===L&&x.postMessage({type:"error",message:String(e&&e.message?e.message:e)})}finally{Ce=!1,!y&&!F&&!$&&Se()&&J()}}function Ut(t,e){const a=n.AVFrame_width(t)|0,r=n.AVFrame_height(t)|0,c=n.AVFrame_format(t)|0;if(a<=0||r<=0)return null;const i=Ft(c),l=i.bitDepth>8?2:1,o=i.isRgb?a:Math.max(1,a+(1<<i.log2ChromaW)-1>>i.log2ChromaW),s=i.isRgb?r:Math.max(1,r+(1<<i.log2ChromaH)-1>>i.log2ChromaH),f=n.AVFrame_data_a(t,0)|0,u=n.AVFrame_data_a(t,1)|0,h=n.AVFrame_data_a(t,2)|0,w=n.AVFrame_linesize_a(t,0)|0,p=n.AVFrame_linesize_a(t,1)|0,m=n.AVFrame_linesize_a(t,2)|0,[_,b]=$e(n.AVFrame_time_base_num?n.AVFrame_time_base_num(t):0,n.AVFrame_time_base_den?n.AVFrame_time_base_den(t):0,Q,re);let v=Z(n.AVFrame_best_effort_timestamp(t),n.AVFrame_best_effort_timestamphi(t),_,b);if(Number.isFinite(v)||(v=Z(n.AVFrame_pts(t),n.AVFrame_ptshi(t),_,b)),Number.isFinite(v)||(v=qe+1/30),v<0&&(v=0),qe=v,N!==null&&v<N-.04)return null;typeof n.growMemViews=="function"&&n.growMemViews();const C=n.HEAPU8,E=f>0&&w>=a*l?f+w*r:-1,P=u>0&&p>=o*l?u+p*s:-1,d=h>0&&m>=o*l?h+m*s:-1;if(!!C&&E>0&&P>0&&d>0&&E<=C.byteLength&&P<=C.byteLength&&d<=C.byteLength&&C){const Y=w*r,ee=p*s,Me=m*s,Fe=Y+ee+Me,G=Et(Fe);if(!G)return null;G.buf.set(C.subarray(f,f+Y),0),G.buf.set(C.subarray(u,u+ee),Y),G.buf.set(C.subarray(h,h+Me),Y+ee),G.sourceWidth=a,G.sourceHeight=r,G.sourceBitDepth=i.bitDepth,G.seekGen=e;const A=G.frame;return A.width=a,A.height=r,A.bitDepth=i.bitDepth,A.log2ChromaW=i.log2ChromaW,A.log2ChromaH=i.log2ChromaH,A.isRgb=i.isRgb,A.isBigEndian=i.isBigEndian,A.colorRange=ae.range,A.colorSpace=ae.space,A.colorTrc=ae.trc,A.colorPrimaries=ae.primaries,A.data=G.buf,A.layout[0].offset=0,A.layout[0].stride=w,A.layout[1].offset=Y,A.layout[1].stride=p,A.layout[2].offset=Y+ee,A.layout[2].stride=m,A.ptsSec=v,G}const T=n.ff_copyout_frame(t);if(!T||!T.data||!T.layout||T.layout.length<3)return null;const U=Et(T.data.byteLength);if(!U)return null;U.buf.set(T.data,0),U.sourceWidth=T.width||a,U.sourceHeight=T.height||r,U.sourceBitDepth=i.bitDepth,U.seekGen=e;const g=U.frame;return g.width=T.width||a,g.height=T.height||r,g.bitDepth=i.bitDepth,g.log2ChromaW=i.log2ChromaW,g.log2ChromaH=i.log2ChromaH,g.isRgb=i.isRgb,g.isBigEndian=i.isBigEndian,g.colorRange=ae.range,g.colorSpace=ae.space,g.colorTrc=ae.trc,g.colorPrimaries=ae.primaries,g.data=U.buf,g.layout[0].offset=T.layout[0].offset,g.layout[0].stride=T.layout[0].stride,g.layout[1].offset=T.layout[1].offset,g.layout[1].stride=T.layout[1].stride,g.layout[2].offset=T.layout[2].offset,g.layout[2].stride=T.layout[2].stride,g.ptsSec=v,U}function Vt(t){if(t.sourceWidth>0&&t.sourceHeight>0&&(t.sourceWidth!==dt||t.sourceHeight!==ht||t.sourceBitDepth!==mt)&&(dt=t.sourceWidth,ht=t.sourceHeight,mt=t.sourceBitDepth,x.postMessage({type:"video-meta-update",width:t.sourceWidth,height:t.sourceHeight,bitDepth:t.sourceBitDepth})),!oe){const a=t.frame.layout[2].offset+t.frame.layout[2].stride*Math.max(1,t.frame.height+(1<<t.frame.log2ChromaH)-1>>t.frame.log2ChromaH),r=t.buf.slice(0,Math.min(t.buf.byteLength,a));fe++,x.postMessage({type:"video-frame-fallback",seekGen:t.seekGen,sourceWidth:t.sourceWidth,sourceHeight:t.sourceHeight,sourceBitDepth:t.sourceBitDepth,frame:{...t.frame,data:r,layout:t.frame.layout.map(c=>({...c}))}},[r.buffer]),me(t);return}if(!de){de=!0,I?.render(t.frame),le=t.frame.ptsSec;const a=t.frame.ptsSec;me(t),x.postMessage({type:"first-frame-rendered",seekGen:L,ptsSec:a,renderBackend:I?.backendName||"webgl2",threadedWasm:ue,workerThreadCount:ie});return}const e=Ne();if(N!==null&&t.frame.ptsSec>=N-.05&&(e.userPaused||!He)){He=!0,I?.render(t.frame),le=t.frame.ptsSec;const a=t.frame.ptsSec;me(t),e.userPaused&&(N=null,nt()),x.postMessage({type:"seek-frame-rendered",seekGen:L,ptsSec:a});return}M.push(t),!pe&&M.length>=Ze&&(pe=!0,N=null,x.postMessage({type:"preroll-video-ready",seekGen:L,bufferedFrames:M.length,firstPtsSec:M[0]?.frame.ptsSec??le}))}function Nt(t,e){if(!n||!k)return!1;let a;if(t!==null){if(a=n.av_packet_make_writable(j),a<0)return!1;n.ff_copyin_packet(j,t),Q&&t.time_base_num&&(t.time_base_num!==Q||t.time_base_den!==re)&&n.av_packet_rescale_ts_js&&(n.av_packet_rescale_ts_js(j,t.time_base_num,t.time_base_den,Q,re),n.AVPacket_time_base_s&&n.AVPacket_time_base_s(j,Q,re))}else n.av_packet_unref(j);if(a=n.avcodec_send_packet(k,t!==null?j:0),n.av_packet_unref(j),a<0&&a!==-6&&a!==-541478725)return!1;let r=!1;for(;!y&&e===L&&!F&&q.length!==0;){const c=n.avcodec_receive_frame(k,te);if(c===-6||c===-541478725||c<0)break;const i=Ut(te,e);n.av_frame_unref(te),i&&(r=!0,Vt(i))}return r}function Gt(t){if(!n||!k)return!0;for(;!y&&t===L&&!F&&q.length>0;){if(!oe&&fe>=Be)return!1;const e=n.avcodec_receive_frame(k,te);if(e===-6||e===-541478725||e<0)return!0;const a=Ut(te,t);n.av_frame_unref(te),a&&Vt(a)}return!1}function _t(){return y||F||ce||q.length===0||!oe&&fe>=Be?!1:R.length>0||$}function we(){if(lt||De||!_t()){!y&&!F&&!$&&R.length===0&&J();return}lt=!0,va()}async function va(){if(lt=!1,De||!n||!k||!_t())return;De=!0;const t=L;try{for(;t===L&&_t();){const e=Gt(t);if(q.length===0||!oe&&fe>=Be)break;if(R.length===0){if($){ct||(ct=!0,Nt(null,t)),e&&Gt(t)&&(ce=!0,pe||(pe=!0,x.postMessage({type:"preroll-video-ready",seekGen:t,bufferedFrames:M.length,firstPtsSec:M[0]?.frame.ptsSec??le,eof:!0})));break}J();break}const a=Ne();if(a.isPlaying&&R.length>4&&qe<a.mediaTimeSec-2.4){let l=-1;for(let o=R.length-1;o>0;o--){const s=R[o];if(s.isKey&&(!Number.isFinite(s.ptsSec)||s.ptsSec<=a.mediaTimeSec+.35)){l=o;break}}if(l>0){for(let o=0;o<l;o++){const s=R.shift();z=Math.max(0,z-s.byteLength)}try{n.avcodec_flush_buffers(k)}catch{}}}let r=0;const i=de&&pe?1:2;for(;r<2&&R.length>0&&q.length>0&&!y&&!F&&t===L;){const l=R.shift();if(z=Math.max(0,z-l.byteLength),O>=3&&l.isDisposable&&!l.isKey){ut++;continue}const o=Nt(l.pkt,t);if(r++,o&&r>=i)break}Se()&&J(),await At()}}catch(e){!y&&t===L&&(x.postMessage({type:"error",message:String(e&&e.message?e.message:e)}),ce=!0)}finally{De=!1,!y&&!F&&!ce&&q.length>0&&(R.length>0||$)&&we()}}function It(t){if(!de||ce||F)return;const e=performance.now(),a=e-Oe>=sa;ve>=5||be>=5||t?(ge=0,a&&O<tt&&e-Re>=oa&&(Qe(O+1),Re=e,ve=0,be=0,x.postMessage({type:"gear-changed",gear:O}))):ve===0&&be===0&&M.length>=Ze?ge===0?ge=e:O>0&&e-ge>=yt&&e-Re>=yt&&(Qe(O-1),Re=e,ge=e,x.postMessage({type:"gear-changed",gear:O})):ge=0}function ba(){let t=le;if(M.length>0&&(t=Math.max(t,M[M.length-1].frame.ptsSec)),R.length>0){const e=R[R.length-1].ptsSec;Number.isFinite(e)&&e>t&&(t=e)}return t}function Wt(t=!1){const e=performance.now();!t&&e-Dt<180||(Dt=e,x.postMessage({type:"render-stats",seekGen:L,lastRenderedPtsSec:le,bufferedVideoEndSec:ba(),queuedFrames:M.length,fps:Lt,droppedFrames:ut,performanceGear:O,decodeEof:ce}))}function Ht(){if(y||!oe)return;const t=Ne();if(t.isPlaying&&de&&!F){const e=t.mediaTimeSec;if(M.length===0){ce?x.postMessage({type:"video-playback-ended",seekGen:L}):(It(!0),we(),J()),Wt();return}for(;M.length>0;){const r=M[0].frame.ptsSec-e;if(r>.016)break;if(r<-.04&&M.length>1){const l=M[1].frame.ptsSec-e;if(l<=.016&&(M.length>=3||l<=-.02||r<-.35)){const s=M.shift();me(s),ut++,ve++;continue}}const c=M.shift();N=null,I?.render(c.frame),le=c.frame.ptsSec,me(c),ft++,ve=0,r<-.12?be++:r>=-.08&&(be=0);const i=performance.now();Le===0?Le=i:i-Le>=1e3&&(Lt=Math.round(ft*1e3/(i-Le)),ft=0,Le=i);break}It(!1),Wt()}}function ya(){if(Ke||!oe)return;Ke=!0;const t=typeof self.requestAnimationFrame=="function";if(t){const e=()=>{if(y||!Ke){ye=0;return}Ht(),ye=self.requestAnimationFrame(e)};ye=self.requestAnimationFrame(e)}ze=setInterval(()=>{y||(t?Se()&&J():Ht())},60)}async function xa(t){K=t.fileSize||0,We=t.blob||null,O=Math.max(0,Math.min(tt,t.initialGear|0||0)),Ae=Math.max(0,t.targetMaxHeight|0||0),Oe=performance.now(),Re=Oe,t.clockSab&&typeof SharedArrayBuffer<"u"&&t.clockSab instanceof SharedArrayBuffer&&(he=new Float64Array(t.clockSab,0,4),Ve=new Int32Array(t.clockSab,0,16)),ca(),t.offscreenCanvas?(oe=!0,I=new $t(t.offscreenCanvas),Ae>0&&I.setMaxRenderHeight(Ae)):oe=!1;const e=String(t.fileName||"").toLowerCase().match(/\.([a-z0-9]{1,8})$/);if(st="input"+(e?"."+e[1]:".mkv"),x.postMessage({type:"status",stage:"loading-core",message:"直接デコーダ (Media Worker / WASM) を読み込んでいます...",renderBackend:I?.backendName}),n=await ma(t.cdns,t.jsFile,t.wasmFile,t.thrJsFile,t.thrWasmFile),y)return;x.postMessage({type:"status",stage:"opening",message:ue?`動画ストリームを解析中 (マルチスレッドWASM ${ie}スレッド)...`:"動画ストリームを解析しています（再エンコードなし）...",renderBackend:I?.backendName}),n.onblockread=(p,m,_)=>{if(y){try{n.ff_block_reader_dev_send(p,m,new Uint8Array(0))}catch{}return}return ua(m,_).then(b=>{y||n.ff_block_reader_dev_send(p,m,b)}).catch(b=>{y||n.ff_block_reader_dev_send(p,m,null,{error:b})})},n.mkblockreaderdev(st,K);const[a,r]=await n.ff_init_demuxer_file(st);if(y)return;if(H=a,Ie=n.av_packet_alloc(),S=r.find(p=>p.codec_type===0)||null,D=r.find(p=>p.codec_type===1)||null,Rt=!!D,!S){x.postMessage({type:"unsupported-codec",reason:"動画内に映像ストリームが見つかりませんでした。"});return}const c=n.avcodec_get_name?n.avcodec_get_name(S.codec_id):String(S.codec_id);if(!n.avcodec_find_decoder(S.codec_id)){x.postMessage({type:"unsupported-codec",codecName:c,reason:`映像コーデック (${c}) は直接デコーダに未収録です。`});return}Q=S.time_base_num||1,re=S.time_base_den||1e3;const l=n.AVCodecParameters_width(S.codecpar)||0,o=n.AVCodecParameters_height(S.codecpar)||0,s=n.AVCodecParameters_format?n.AVCodecParameters_format(S.codecpar):-1,f=s>=0?Ft(s):{bitDepth:8};dt=l,ht=o,mt=f.bitDepth,ae={range:n.AVCodecParameters_color_range?n.AVCodecParameters_color_range(S.codecpar):1,space:n.AVCodecParameters_color_space?n.AVCodecParameters_color_space(S.codecpar):1,trc:n.AVCodecParameters_color_trc?n.AVCodecParameters_color_trc(S.codecpar):1,primaries:n.AVCodecParameters_color_primaries?n.AVCodecParameters_color_primaries(S.codecpar):1};let u=0;try{const p=n.AVFormatContext_duration(H),m=n.AVFormatContext_durationhi(H),_=Z(p,m,1,1e6);Number.isFinite(_)&&_>0&&_<86400*7&&(u=_)}catch{}u<=0&&Number.isFinite(S.duration)&&S.duration>0&&(u=S.duration),await _a(S.codec_id,S.codecpar);let h=null;if(D){Xe=D.time_base_num||1,Ye=D.time_base_den||48e3;const p=n.avcodec_get_name?n.avcodec_get_name(D.codec_id):String(D.codec_id),m=n.AVCodecParameters_sample_rate?n.AVCodecParameters_sample_rate(D.codecpar):48e3;let _=2;try{_=n.AVCodecParameters_ch_layout_nb_channels&&n.AVCodecParameters_ch_layout_nb_channels(D.codecpar)||n.AVCodecParameters_channels&&n.AVCodecParameters_channels(D.codecpar)||2}catch{}const b=n.AVCodecParameters_profile?n.AVCodecParameters_profile(D.codecpar):0;let v=null;try{const E=n.AVCodecParameters_extradata(D.codecpar),P=n.AVCodecParameters_extradata_size(D.codecpar);E&&P>0&&P<65536&&(v=n.copyout_u8(E,P))}catch{}if(n.avcodec_find_decoder(D.codec_id))try{const E=n.ff_init_decoder(D.codec_id,{codecpar:D.codecpar,time_base:[Xe,Ye]}),P=E&&typeof E.then=="function"?await E:E;se=P[1],it=P[2],ot=P[3],Ee=!0}catch{Ee=!1}h={codecId:D.codec_id,codecName:p,sampleRate:m||48e3,channels:_||2,profile:b,extradata:v,decodedInWorker:Ee}}const w=h&&h.extradata&&!(typeof SharedArrayBuffer<"u"&&h.extradata.buffer instanceof SharedArrayBuffer)?[h.extradata.buffer]:[];x.postMessage({type:"ready",width:l,height:o,bitDepth:f.bitDepth,codecName:c,durationSec:u,audioMeta:h,renderBackend:I?.backendName||"webgl2",threadedWasm:ue,workerThreadCount:ie},w),ya(),J()}async function Sa(t){if(y||!n||!H)return;L=t.seekGen,F=!0,$=!1,ct=!1,ce=!1,pe=!1,fe=0,ve=0,be=0,Oe=performance.now();const e=Math.max(0,Number(t.timeSec)||0);N=e,He=!1,qe=e,Te=e,le=e,R.length=0,z=0,nt(),V=-1,W=null,ne=-1,xe=null;let a=0;for(;(Ce||De)&&a<60;)await new Promise(r=>setTimeout(r,5)),a++;if(!(y||t.seekGen!==L))try{let r=-1;if(S&&Q>0&&re>0){const c=Math.max(0,Math.round(e*re/Q)),[i,l]=kt(c);r=n.av_seek_frame(H,S.index,i,l,1),r&&typeof r.then=="function"&&(r=await r)}if(r<0){const c=Math.max(0,Math.round(e*1e6)),[i,l]=kt(c);if(r=n.av_seek_frame(H,-1,i,l,1),r&&typeof r.then=="function"&&(r=await r),r<0&&n.avformat_seek_file){const o=n.avformat_seek_file(H,-1,0,0,i,l,i,l,0);o&&typeof o.then=="function"&&await o}}k&&n.avcodec_flush_buffers(k),se&&n.avcodec_flush_buffers(se),x.postMessage({type:"seek-done",seekGen:t.seekGen,targetSec:e})}catch(r){x.postMessage({type:"seek-done",seekGen:t.seekGen,targetSec:e,error:String(r)})}finally{t.seekGen===L&&(F=!1,J())}}function wa(){y=!0,Ke=!1,ye&&typeof self.cancelAnimationFrame=="function"&&(self.cancelAnimationFrame(ye),ye=0),ze!==null&&(clearInterval(ze),ze=null),Pe.forEach(t=>t.reject(new Error("Worker destroyed"))),Pe.clear(),R.length=0,z=0,nt(),q.length=0,I&&(I.destroy(),I=null);try{n&&(k&&n.ff_free_decoder(k,j,te),se&&n.ff_free_decoder(se,it,ot),Ie&&n.av_packet_free_js(Ie),H&&n.avformat_close_input_js(H),n.PThread&&typeof n.PThread.terminateAllThreads=="function"&&n.PThread.terminateAllThreads())}catch{}_e&&(URL.revokeObjectURL(_e),_e=null),We=null,B=null,W=null,xe=null}x.onmessage=t=>{const e=t.data;if(!(!e||!e.type)){if(e.type==="read-response"){const a=Pe.get(e.reqId);a&&(Pe.delete(e.reqId),e.error?a.reject(new Error(e.error)):a.resolve(new Uint8Array(e.buffer)));return}if(e.type==="clock-sync"){xt=Number(e.anchorMediaSec)||0,St=Number(e.syncEpochMs)||performance.timeOrigin+performance.now(),at=Number(e.playbackRate)||1,wt=Number(e.audioBufferedSec)||0,rt=!!e.isPlaying,Mt=!!e.userPaused,Se()&&J();return}if(e.type==="set-config"){typeof e.targetMaxHeight=="number"&&(Ae=Math.max(0,e.targetMaxHeight|0),I?.setMaxRenderHeight(Ae)),typeof e.gear=="number"&&Qe(e.gear);return}if(e.type==="fallback-consumed"){fe=Math.max(0,fe-(e.count||1)),we();return}if(e.type==="wake-demux"){J(),we();return}e.type==="init"?xa(e).catch(a=>{y||x.postMessage({type:"error",message:String(a&&a.message?a.message:a)})}):e.type==="seek"?Sa(e):e.type==="destroy"&&wa()}}})();
