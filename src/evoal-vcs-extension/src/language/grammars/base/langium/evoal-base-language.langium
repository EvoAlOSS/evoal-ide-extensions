grammar BaseLanguage
import 'Terminals'
import 'types-types'

entry ExpressionRule returns Expression:
    OrExpressionRule 
;

OrExpressionRule returns OrExpression:
    subExpressions+=XorExpressionRule  ("OR" subExpressions+=XorExpressionRule  )*  
;

XorExpressionRule returns XorExpression:
    subExpressions+=AndExpressionRule  ("XOR" subExpressions+=AndExpressionRule  )*  
;

AndExpressionRule returns AndExpression:
    subExpressions+=NotExpressionRule  ("AND" subExpressions+=NotExpressionRule  )*  
;

NotExpressionRule returns NotExpression:
    (negated?="!" )? operand=ComparisonExpressionRule   
;

ComparisonExpressionRule returns ComparisonExpression:
    leftOperand=AddOrSubtractExpressionRule  (comparison+=PartialComparisonExpressionRule )*  
;

PartialComparisonExpressionRule returns PartialComparisonExpression:
    operator=ComparisonOperator  subExpression=AddOrSubtractExpressionRule   
;

ComparisonOperator returns ComparisonOperator:
    ComparisonOperator_GreaterThan | ComparisonOperator_GreaterEqual | 
    ComparisonOperator_Equal | ComparisonOperator_Unequal | ComparisonOperator_LessEqual | 
    ComparisonOperator_LessThan
;

ComparisonOperator_GreaterThan returns ComparisonOperator_GreaterThan: '>' ;
ComparisonOperator_GreaterEqual returns string: ">=" ;
ComparisonOperator_Equal returns string: "=" ;
ComparisonOperator_Unequal returns string: "!=" ;
ComparisonOperator_LessEqual returns string: "<=" ;
ComparisonOperator_LessThan returns string: "<" ;

AddOrSubtractExpressionRule returns AddOrSubtractExpression:
    leftOperand=MultiplyDivideModuloExpressionRule  (operators+=AddOrSubtractOperator  operands+=MultiplyDivideModuloExpressionRule  )*  
;

AddOrSubtractOperator returns AddOrSubtractOperator:
    AddOrSubtractOperator_Add | AddOrSubtractOperator_Subtract
;
AddOrSubtractOperator_Add returns AddOrSubtractOperator_Add: '+' ;
AddOrSubtractOperator_Subtract returns AddOrSubtractOperator_Subtract: '-' ;

MultiplyDivideModuloExpressionRule returns MultiplyDivideModuloExpression:
    leftOperand=PowerOfExpressionRule  (operators+=MultiplyDivideModuloOperator  operands+=PowerOfExpressionRule  )*  
;

MultiplyDivideModuloOperator returns MultiplyDivideModuloOperator:
    MultiplyDivideModuloOperator_Multiply | MultiplyDivideModuloOperator_Divide | MultiplyDivideModuloOperator_Modulo
;
MultiplyDivideModuloOperator_Multiply returns MultiplyDivideModuloOperator_Multiply: '*' ;
MultiplyDivideModuloOperator_Divide returns MultiplyDivideModuloOperator_Divide: "/" ;
MultiplyDivideModuloOperator_Modulo returns MultiplyDivideModuloOperator_Modulo: '%' ;

PowerOfExpressionRule returns PowerOfExpression:
    leftOperand=UnaryAddOrSubtractExpressionRule  ('^' rightOperand=PowerOfExpressionRule  )?  
;

UnaryAddOrSubtractExpressionRule returns UnaryAddOrSubtractExpression:
    (operators+=AddOrSubtractOperator )* subExpression=ReadExpressionRule   
;

ReadExpressionRule returns ReadExpression:
    ListRule | CallRule | LiteralRule | ParanthesesRule | ReferenceRule
;

ListRule returns List:
    {List} '[' (values+=ReadExpressionRule  (',' values+=ReadExpressionRule  )* )? ']'  
;

ParanthesesRule returns Parantheses:
    '(' subExpression=ExpressionRule  ')'  
;

CallRule returns Call:
    function=[FunctionDefinition:QualifiedName ] '(' (parameters+=ExpressionRule  (',' parameters+=ExpressionRule  )* )? ')'  
;

ReferenceRule returns ConstantExpression:
    EnumLiteralDefinitionReferenceRule | LiteralDefinitionReferenceRule | TypeDefinitionReferenceRule | SelfReferenceRule
;

SelfReferenceRule returns SelfReference:
    {SelfReference} 'value'  
;

EnumLiteralRule returns EnumLiteralDefinition:
    name=StringOrId  
;

EnumLiteralDefinitionReferenceRule returns EnumLiteralDefinitionReference:
    definition=[EnumLiteralDefinition:QualifiedName]
    ;

LiteralDefinitionReferenceRule returns LiteralDefinitionReference:
    definition=[LiteralDefinition:QualifiedName ] 
;

TypeDefinitionReferenceRule returns TypeDefinitionReference:
    BaseDataReferenceRule | StructuredDataDescriptionReferenceRule 
;

BaseDataReferenceRule returns TypeDefinitionReference:
    'data' definition=[BaseDataDescription:QualifiedName ]  
;

StructuredDataDescriptionReferenceRule returns TypeDefinitionReference:
    'instance' definition=[StructuredDataDescription:QualifiedName ]  
;

LiteralRule returns Literal:
    NumberLiteralRule | StringLiteralRule | BooleanLiteralRule | InstanceLiteralRule
;

InstanceLiteralRule returns Instance:
    definition=[ClassDefinition:QualifiedName ] '{' attributes+=AttributeRule * '}'  
;

AttributeRule returns Attribute:
    definition=[AttributeDefinition:StringOrId ] ':=' value=ExpressionRule  ';'  
;

NumberLiteralRule returns NumberLiteral:
    RealLiteralRule | IntegerLiteralRule 
;

RealLiteralRule returns RealLiteral:
    literal=DOUBLE  (factor=Factor )?  
;

IntegerLiteralRule returns IntegerLiteral:
    literal=INT  (factor=Factor )?  
;

StringLiteralRule returns StringLiteral:
    literal=STRING  
;

Factor returns Factor:
    Factor_Yotta | Factor_Zetta | Factor_Exa | Factor_Peta | Factor_Tera | Factor_Giga | Factor_Mega | Factor_Kilo | Factor_Hecto | Factor_Deka | Factor_Deci | Factor_Centi | Factor_Milli | Factor_Micro | Factor_Nano | Factor_Piko | Factor_Femto | Factor_Atto | Factor_Zepto | Factor_Yocto
;

Factor_Yotta returns Factor_Yotta: 'Y' ;
Factor_Zetta returns Factor_Zetta: 'Z' ;
Factor_Exa returns Factor_Exa: 'E' ;
Factor_Peta returns Factor_Peta: 'P' ;
Factor_Tera returns Factor_Tera: 'T' ;
Factor_Giga returns Factor_Giga: 'G' ;
Factor_Mega returns Factor_Mega: 'M' ;
Factor_Kilo returns Factor_Kilo: 'k' ;
Factor_Hecto returns Factor_Hecto: 'h' ;
Factor_Deka returns Factor_Deka: 'da' ;
Factor_Deci returns Factor_Deci: 'd' ;
Factor_Centi returns Factor_Centi: 'c' ;
Factor_Milli returns Factor_Milli: 'm' ;
Factor_Micro returns Factor_Micro: 'µ' ;
Factor_Nano returns Factor_Nano: 'n' ;
Factor_Piko returns Factor_Piko: 'p' ;
Factor_Femto returns Factor_Femto: 'f' ;
Factor_Atto returns Factor_Atto: 'a' ;
Factor_Zepto returns Factor_Zepto: 'z' ;
Factor_Yocto returns Factor_Yocto: 'y' ;

BooleanLiteralRule returns BooleanLiteral:
    {BooleanLiteral} (literal?='true'  | 'false' ) 
;

ClassDefinitionRule returns ClassDefinition:
    (constraints+=ConstraintRule )* (abstract?='abstract' )? 'type' name=StringOrId  ('extends' superType=[ClassDefinition:QualifiedName ] )? '{' attributes+=AttributeDefinitionRule * '}'  
;

ConstraintRule returns Instance:
    '@' InstanceLiteralRule  
;

AttributeDefinitionRule returns AttributeDefinition:
    (constraints+=ConstraintRule )* name=StringOrId  ':' (optional?='optional')?  ^type=TypeRule  (':=' initialisation=ExpressionRule  )? ';'  
;

TypeRule returns Type:
    ArrayTypeRule | BaseTypeRule | TypeReferenceRule | EnumReferenceRule | ExpressionTypeRule | LiteralTypeRule | DataTypeRule 
;

BaseTypeRule returns BaseType:
    StringTypeRule | IntTypeRule | RealTypeRule | BooleanTypeRule | VoidTypeRule 
;

EnumReferenceRule returns DefinitionReference:
    'enum' definition=[EnumDefinition:QualifiedName ]  
;

TypeReferenceRule returns DefinitionReference:
    'instance' definition=[ClassDefinition:QualifiedName ]  
;

LiteralTypeRule returns LiteralType:
    {LiteralType} 'literal'  
;

DataTypeRule returns DataType:
    {DataType} 'data'  
;

StringTypeRule returns StringType:
    {StringType} 'string'  
;

ExpressionTypeRule returns ExpressionType:
    {ExpressionType} 'expression'  
;

IntTypeRule returns IntType:
    {IntType} 'int'  
;

RealTypeRule returns RealType:
    {RealType} 'real'  
;

BooleanTypeRule returns BooleanType:
    {BooleanType} 'boolean'  
;

VoidTypeRule returns VoidType:
    {VoidType} 'void'  
;

ArrayTypeRule returns ArrayType:
    'array' elements=TypeRule   
;

FunctionDefinitionRule returns FunctionDefinition:
    'def' ^type=TypeRule  name=StringOrId  '(' (parameters+=ParameterRule  (',' parameters+=ParameterRule  )* )? ')' ';'  
;

ConstantDefinitionRule returns ConstantDefinition:
    'const' ^type=TypeRule  name=StringOrId  ':=' value=ExpressionRule  ';'  
;

ParameterRule returns Parameter:
    ^type=TypeRule  name=StringOrId   
;

ImportRule returns Import:
    'import' language=STRING  'from' importedNamespace=QualifiedName  ";"  
;

QualifiedName returns string:
    StringOrId ('.' StringOrId )*  
;

StringOrId returns string:
    QUOTED_ID | ID 
;
