# 顺序表删除所有 x 双指针算法错题

## 错题信息

- 科目：数据结构
- 章节：第 2 章 线性表 · 顺序表算法
- 收录日期：2026-12-19
- 我的答案：未作答
- 正确答案：read/write 双指针原地压缩；时间复杂度 O(n)，空间复杂度 O(1)
- 状态：待复刷（艾宾浩斯第 1 轮）

## 题目

对长度为 n 的顺序表 L，编写时间复杂度 O(n)、空间复杂度 O(1) 的算法，删除顺序表中所有值为 x 的数据元素，并保持其余元素的相对次序。

## 根因分析

这是算法设计题，不能只背“双指针”三个字。关键是把读指针 read 与写指针 write 的职责分清楚：read 负责扫描原数组每个元素，write 负责存放下一个保留元素。

易错点有三个：
1. 把判断条件写成 `L.data[read] == x`，那就变成“只保留 x”，与题意相反。
2. 在写入前先递增 write，导致第一个保留元素写到下标 1，丢失下标 0 或最后长度错误。
3. 忘记循环结束后令 `L.length = write`，逻辑数组长度仍是旧值。

正确性依据：在处理 read 之前，区间 `[0, write)` 恰好是前缀 `[0, read)` 删除所有 x 后的结果；且因为 write 只在保留元素时递增，始终有 `write <= read`，所以写入 `L.data[write]` 不会覆盖尚未读取的元素。

## 完整知识点梳理

### 完整算法（0 下标顺序表）

```c
#define MAXSIZE 1000
typedef int ElemType;

typedef struct {
    ElemType data[MAXSIZE];
    int length;
} SqList;

// 删除顺序表 L 中所有值为 x 的元素，保持其余元素相对次序
// 时间 O(n)，空间 O(1)
void deleteAllX(SqList *L, ElemType x) {
    int write = 0;  // 下一个保留元素的写入位置
    for (int read = 0; read < L->length; ++read) {
        if (L->data[read] != x) {
            L->data[write] = L->data[read];
            ++write;
        }
    }
    L->length = write;  // 更新逻辑长度
}
```

### 关键语句填空版

```c
void deleteAllX(SqList *L, ElemType x) {
    int write = 0;
    for (int read = 0; read < L->length; ++read) {
        if (L->data[read] ____ x) {   // 空1：保留不等于 x 的元素
            L->data[____] = L->data[read];  // 空2：写到 write 位置
            ____;                     // 空3：写指针后移
        }
    }
    L->length = ____;                 // 空4：更新逻辑长度
}
```

空1：`!=`；空2：`write`；空3：`++write`；空4：`write`。

### 执行过程示意

```text
L = [1, 2, 3, 2, 4], x = 2, length = 5

read=0: 1 != 2 -> data[0]=1, write: 0 -> 1
read=1: 2 == 2 -> 不写, write=1
read=2: 3 != 2 -> data[1]=3, write: 1 -> 2
read=3: 2 == 2 -> 不写, write=2
read=4: 4 != 2 -> data[2]=4, write: 2 -> 3

循环结束：L->length = write = 3
结果：L = [1, 3, 4, 4, 4]（物理后两位是残留值），逻辑长度 3，即 [1, 3, 4]
```

**关键判定法则**：
1. `read` 扫描所有旧元素，`write` 只指向下一个保留位置。
2. 判断条件必须是 `data[read] != x`，满足条件才写入。
3. 写入语句是 `data[write] = data[read]`，随后才 `++write`。
4. 循环结束后必须 `length = write`，不是 `read`，也不是 `write - 1`。
5. 由于 `write <= read`，原地压缩不会覆盖尚未读取的元素。

## 复刷清单

### 举一反三 5 题

1. 【代码片段填空】在下列算法中，空1应填（ ）。
   ```c
   for (int read = 0; read < L->length; ++read) {
       if (L->data[read] ____ x) {
           L->data[write] = L->data[read];
           ++write;
       }
   }
   ```
   A. `==`　B. `!=`　C. `<`　D. `>`
   **答案：B**。题意是删除 x，所以保留 `!= x` 的元素。

2. 【代码片段填空】在下列算法中，空2应填（ ）。
   ```c
   if (L->data[read] != x) {
       L->data[____] = L->data[read];
       ++write;
   }
   ```
   A. `read`　B. `write`　C. `write + 1`　D. `read + 1`
   **答案：B**。写到下一个保留位置 write。

3. 【代码片段填空】循环结束后，应执行的语句是（ ）。
   ```c
   for (int read = 0; read < L->length; ++read) { ... }
   ____;  // 更新顺序表逻辑长度
   ```
   A. `L->length = read`　B. `L->length = write`　C. `L->length = write - 1`　D. 不需要更新
   **答案：B**。write 是保留元素个数，也是新逻辑长度。

4. 【执行结果题】对顺序表 `[1,2,3,2,4]` 执行完整 `deleteAllX(&L, 2)` 后，逻辑表内容是（ ）。
   A. `[1,2,3,2,4]`　B. `[1,3,4]`　C. `[2,2]`　D. `[1,3,4,4,4]`
   **答案：B**。物理数组后两位可能是残留值，但逻辑长度变为 3，逻辑表是 `[1,3,4]`。

5. 【复杂度题】完整算法如下，其空间复杂度是（ ）。
   ```c
   void f(SqList *L, ElemType x) {
       int write = 0;
       for (int read = 0; read < L->length; ++read)
           if (L->data[read] != x) L->data[write++] = L->data[read];
       L->length = write;
   }
   ```
   A. `O(n)`　B. `O(log n)`　C. `O(1)`　D. `O(n log n)`
   **答案：C**。只使用 read、write 两个辅助变量，原地压缩。

### 历年真题风格练习

1. 【统考风格·完整函数】完整函数如下，关于该函数的功能和复杂度，正确的是（ ）。
   ```c
   void f(SqList *L, ElemType x) {
       int write = 0;
       for (int read = 0; read < L->length; ++read) {
           if (L->data[read] != x) {
               L->data[write++] = L->data[read];
           }
       }
       L->length = write;
   }
   ```
   A. 删除所有 x，时间 O(n)，空间 O(1)
   B. 只保留所有 x，时间 O(n)，空间 O(1)
   C. 删除所有 x，时间 O(n²)，空间 O(n)
   D. 不能保持剩余元素相对次序
   **答案：A**。这是标准 read/write 原地压缩，保持相对次序。

2. 【统考风格·代码片段】下列代码片段执行后，若原表为 `[3,1,3,2,3]` 且 x=3，则 `write` 的值是（ ）。
   ```c
   int write = 0;
   for (int read = 0; read < L->length; ++read)
       if (L->data[read] != x) ++write;
   ```
   A. 1　B. 2　C. 3　D. 5
   **答案：B**。非 3 的元素只有 1 和 2。

3. 【统考风格·不变量】处理下标 read 之前，`[0, write)` 的含义是（ ）。
   A. 尚未扫描的原始数据
   B. 前缀 `[0, read)` 删除 x 后的结果
   C. 所有等于 x 的元素
   D. 已经排序的保留元素
   **答案：B**。这是该双指针算法正确性的核心不变量。

## 复习记录

- 2026-12-19：用户给出算法题参考答案截图，并明确要求以后这类算法题“算法写好，关键地方做选择题填空”。本题按新格式建档：给完整 C 算法，再围绕判断条件、写入位置、指针更新、长度更新和复杂度出填空选择题。
- 2026-12-19：事实自查：read/write 双指针一遍扫描，时间 O(n)、空间 O(1)；`write <= read` 保证不会覆盖未读元素。已调用两个不同大模型 API（glm-5.4、kimi-k3.1-pro）独立作答全部 13 道填空/代码题；中途发现两处题干歧义并修正，最终两边全部一致，无分歧。

## 考研速记规律（一看就会）

1. **读写分工一眼定**：read 只管扫旧表，write 只管放新表。
2. **保留条件看动词**：删除 x 就写 `!= x`；只保留 x 才写 `== x`，别把目标读反。
3. **先写后移，最后改长**：`data[write]=data[read]` 之后才 `++write`，循环结束再 `length=write`。
4. **不变量保正确**：处理 read 前，`[0,write)` 是已扫描前缀删 x 后的结果；`write<=read` 保证原地覆盖安全。
5. **算法题填空先抓四个空**：判断条件、写入下标、指针递增、长度更新；这四处错了，整题基本就错。
