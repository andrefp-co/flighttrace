// FlightTrace 90. A bounded stdin/stdout service for sorted section queries.
// The GPU sees only the three span coordinates per triangle and station words.
// The host owns interpolation, volume, stresses and every other calculation.
#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include <stdint.h>
#include <stdio.h>

static NSString *kernel(void) {
    return @"#include <metal_stdlib>\n"
           @"using namespace metal;\n"
           // Preserve subnormals. Collapse signed zeros only for numerical comparisons.
           @"uint key(uint b){if((b&0x7fffffffu)==0u)b=0u;"
           @"return (b&0x80000000u)?~b:(b^0x80000000u);}\n"
           @"uint lb(constant uint *s,uint k){uint a=0u,b=32u;while(a<b){"
           @"uint c=(a+b)/2u; if(key(s[c])<k) a=c+1u;else b=c;}return a;}\n"
           @"kernel void xr90(device const uint *p [[buffer(0)]],"
           @"constant uint *s [[buffer(1)]],device ushort *r [[buffer(2)]],"
           @"uint i [[thread_position_in_grid]]) {"
           @"uint x=key(p[3*i]),y=key(p[3*i+1]),z=key(p[3*i+2]);"
           @"uint lo=min(x,min(y,z)),hi=max(x,max(y,z));"
           @"r[i]=ushort(lb(s,lo)|(lb(s,hi)<<8));}\n";
}
static int serve(void) {
    id<MTLDevice> gpu = MTLCreateSystemDefaultDevice();
    if (!gpu || !gpu.hasUnifiedMemory) return 2;
    NSError *error = nil;
    id<MTLLibrary> library = [gpu newLibraryWithSource:kernel() options:nil error:&error];
    if (!library) return 3;
    id<MTLFunction> fn = [library newFunctionWithName:@"xr90"];
    if (!fn) return 4;
    id<MTLComputePipelineState> pipeline =
        [gpu newComputePipelineStateWithFunction:fn error:&error];
    id<MTLCommandQueue> queue = [gpu newCommandQueue];
    if (!pipeline || !queue) return 5;
    const NSUInteger width = MIN(pipeline.maxTotalThreadsPerThreadgroup,
                                 pipeline.threadExecutionWidth * 4);
    if (!width) return 6;
    id<MTLBuffer> input = nil, output = nil;
    uint32_t count = 0;
    uint32_t header[33];
    // A zero triangle count requests the previous, resident input.
    while (fread(header, sizeof(header), 1, stdin) == 1) {
        @autoreleasepool {
            if ([NSProcessInfo processInfo].thermalState >= NSProcessInfoThermalStateSerious)
                return 7;
            if (header[0]) {
                if (header[0] > 1000000) return 8;
                if (header[0] != count) {
                    count = header[0];
                    input = [gpu newBufferWithLength:12 * count options:MTLResourceStorageModeShared];
                    output = [gpu newBufferWithLength:2 * count options:MTLResourceStorageModeShared];
                    if (!input || !output) return 9;
                }
                if (fread(input.contents, 12, count, stdin) != count) return 10;
            }
            if (!count) return 11;
            id<MTLCommandBuffer> command = [queue commandBuffer];
            id<MTLComputeCommandEncoder> encoder = [command computeCommandEncoder];
            if (!command || !encoder) return 12;
            [encoder setComputePipelineState:pipeline];
            [encoder setBuffer:input offset:0 atIndex:0];
            [encoder setBytes:header + 1 length:128 atIndex:1];
            [encoder setBuffer:output offset:0 atIndex:2];
            [encoder dispatchThreads:MTLSizeMake(count, 1, 1)
                  threadsPerThreadgroup:MTLSizeMake(width, 1, 1)];
            [encoder endEncoding];
            [command commit];
            [command waitUntilCompleted];
            if (command.status != MTLCommandBufferStatusCompleted) return 13;
            if (fwrite(output.contents, 2, count, stdout) != count || fflush(stdout)) return 14;
        }
    }
    return feof(stdin) ? 0 : 15;
}
int main(void) {
    @autoreleasepool { return serve(); }
}
